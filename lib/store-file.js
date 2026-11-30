'use strict';
// Saves everything in one JSON file (data/db.json). Used when running on your own computer.
//
// Every store provides the same async methods:
//   getAccount() / setAccountIfNone(account) -> true if created
//   getSession(key) / putSession(key, {created, expires}) / deleteSession(key)
//   getSettings() / setSettings({muted})
//   getResetAt() / reset(isoTime)
//   addAttempts(list) -> number added (ids already saved are skipped)
//   getStars() -> { itemId: best stars since the last reset }
//   listAttempts() -> all attempts, oldest first
//   countFailures(ip) / addFailure(ip, windowSec)   (login rate limiting)
const fs = require('fs');
const path = require('path');

const BACKUPS_KEPT = 14;

module.exports = function fileStore(dataDir) {
  const DB_FILE = path.join(dataDir, 'db.json');
  const BACKUP_DIR = path.join(dataDir, 'backups');
  const emptyDb = () => ({ version: 1, account: null, sessions: {}, settings: { muted: false }, resetAt: null, attempts: [] });

  let db;
  try {
    db = { ...emptyDb(), ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) };
  } catch (e) {
    if (e.code !== 'ENOENT') {
      throw new Error(`Could not read ${DB_FILE}: ${e.message}. Not overwriting it. Fix or move that file (backups are in ${BACKUP_DIR}), then start again.`);
    }
    db = emptyDb();
  }
  for (const [k, s] of Object.entries(db.sessions)) if (!s || s.expires <= Date.now()) delete db.sessions[k];

  // Keep one copy per day of the last good file before changing it.
  function backupOncePerDay() {
    if (!fs.existsSync(DB_FILE)) return;
    const target = path.join(BACKUP_DIR, `db-${new Date().toISOString().slice(0, 10)}.json`);
    if (fs.existsSync(target)) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.copyFileSync(DB_FILE, target);
    const old = fs.readdirSync(BACKUP_DIR).filter((f) => /^db-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    old.slice(0, Math.max(0, old.length - BACKUPS_KEPT)).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  }
  function save() {
    fs.mkdirSync(dataDir, { recursive: true });
    backupOncePerDay();
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, DB_FILE); // swap in whole, so a crash never leaves a half-written file
  }

  const failures = new Map(); // ip -> { count, until }

  return {
    name: `file ${DB_FILE}`,
    async getAccount() { return db.account; },
    async setAccountIfNone(account) {
      if (db.account) return false;
      db.account = account;
      save();
      return true;
    },
    async getSession(key) {
      const s = db.sessions[key];
      return s && s.expires > Date.now() ? s : null;
    },
    async putSession(key, s) { db.sessions[key] = s; save(); },
    async deleteSession(key) { if (db.sessions[key]) { delete db.sessions[key]; save(); } },
    async getSettings() { return db.settings || { muted: false }; },
    async setSettings(s) { db.settings = s; save(); },
    async getResetAt() { return db.resetAt; },
    async reset(at) { db.resetAt = at; save(); },
    async addAttempts(list) {
      const seen = new Set(db.attempts.map((a) => a.id));
      let added = 0;
      for (const a of list) if (!seen.has(a.id)) { db.attempts.push(a); seen.add(a.id); added++; }
      if (added) save();
      return added;
    },
    async getStars() {
      const stars = {};
      for (const a of db.attempts) {
        if (!a.completed || (db.resetAt && a.finishedAt <= db.resetAt)) continue;
        stars[a.itemId] = Math.max(stars[a.itemId] || 0, a.stars);
      }
      return stars;
    },
    async listAttempts() {
      return [...db.attempts].sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : a.finishedAt > b.finishedAt ? 1 : 0));
    },
    async countFailures(ip) {
      const f = failures.get(ip);
      return f && f.until > Date.now() ? f.count : 0;
    },
    async addFailure(ip, windowSec) {
      const f = failures.get(ip);
      if (f && f.until > Date.now()) f.count++;
      else failures.set(ip, { count: 1, until: Date.now() + windowSec * 1000 });
    },
  };
};
