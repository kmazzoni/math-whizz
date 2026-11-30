'use strict';
// Saves everything in Supabase (Postgres) through its REST API. Used on Vercel.
// Needs the two tables from supabase/schema.sql. Same methods as store-file.js.
// The secret key stays on the server; the app's pages never see it.

module.exports = function supabaseStore(url, key) {
  const base = url.replace(/\/+$/, '') + '/rest/v1';
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // older "service_role" keys are JWTs
  const enc = encodeURIComponent;

  async function rest(method, pathAndQuery, body, prefer) {
    const r = await fetch(base + pathAndQuery, {
      method,
      headers: prefer ? { ...headers, Prefer: prefer } : headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
    if (!r.ok) {
      const code = data && data.code;
      if (code === 'PGRST205' || code === '42P01') {
        throw new Error('The Math Whizz tables were not found in Supabase. Run supabase/schema.sql in the Supabase SQL editor.');
      }
      throw new Error(`Supabase ${method} ${pathAndQuery.split('?')[0]} failed (${r.status}): ${(data && (data.message || data.hint)) || text}`);
    }
    return data;
  }

  // Reads every row, 1000 at a time (Supabase's per-request limit).
  async function fetchAll(pathAndQuery) {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await rest('GET', `${pathAndQuery}&limit=1000&offset=${offset}`);
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }

  // Small key/value table for the login, sessions, settings and reset time.
  async function kvGet(k) {
    const rows = await rest('GET', `/mw_kv?key=eq.${enc(k)}&select=value,expires_at`);
    const row = rows && rows[0];
    if (!row || (row.expires_at && Date.parse(row.expires_at) <= Date.now())) return null;
    return row.value;
  }
  const kvSet = (k, value, expiresAt = null) =>
    rest('POST', '/mw_kv?on_conflict=key', [{ key: k, value, expires_at: expiresAt }], 'resolution=merge-duplicates,return=minimal');
  const kvDel = (k) => rest('DELETE', `/mw_kv?key=eq.${enc(k)}`, undefined, 'return=minimal');

  return {
    name: 'Supabase',
    getAccount: () => kvGet('account'),
    async setAccountIfNone(account) {
      const rows = await rest('POST', '/mw_kv?on_conflict=key&select=key', [{ key: 'account', value: account }],
        'resolution=ignore-duplicates,return=representation');
      return Array.isArray(rows) && rows.length === 1;
    },
    getSession: (k) => kvGet(`session:${k}`),
    async putSession(k, s) {
      await kvSet(`session:${k}`, s, new Date(s.expires).toISOString());
      await rest('DELETE', `/mw_kv?expires_at=lt.${enc(new Date().toISOString())}`, undefined, 'return=minimal'); // tidy up old ones
    },
    deleteSession: (k) => kvDel(`session:${k}`),
    async getSettings() { return (await kvGet('settings')) || { muted: false }; },
    setSettings: (s) => kvSet('settings', s),
    getResetAt: () => kvGet('resetAt'),
    reset: (at) => kvSet('resetAt', at),
    async addAttempts(list) {
      const rows = list.map((a) => ({ id: a.id, item_id: a.itemId, finished_at: a.finishedAt, completed: a.completed, stars: a.stars, data: a }));
      const inserted = await rest('POST', '/mw_attempts?on_conflict=id&select=id', rows, 'resolution=ignore-duplicates,return=representation');
      return Array.isArray(inserted) ? inserted.length : 0;
    },
    async getStars() {
      const resetAt = await kvGet('resetAt');
      const rows = await fetchAll(`/mw_attempts?select=item_id,stars&completed=eq.true&stars=gt.0${resetAt ? `&finished_at=gt.${enc(resetAt)}` : ''}&order=id.asc`);
      const stars = {};
      for (const r of rows) stars[r.item_id] = Math.max(stars[r.item_id] || 0, r.stars);
      return stars;
    },
    async listAttempts() {
      return (await fetchAll('/mw_attempts?select=data&order=finished_at.asc,id.asc')).map((r) => r.data);
    },
    async countFailures(ip) {
      const f = await kvGet(`fail:${ip}`);
      return f && f.until > Date.now() ? f.count : 0;
    },
    async addFailure(ip, windowSec) {
      const f = await kvGet(`fail:${ip}`);
      const next = f && f.until > Date.now() ? { count: f.count + 1, until: f.until } : { count: 1, until: Date.now() + windowSec * 1000 };
      await kvSet(`fail:${ip}`, next, new Date(next.until).toISOString());
    },
  };
};
