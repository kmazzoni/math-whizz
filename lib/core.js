'use strict';
// The Math Whizz API: login, sessions and saved progress. Storage-agnostic: works with
// the local file store (store-file.js) or Supabase (store-supabase.js), on your computer or on Vercel.
const crypto = require('crypto');

const SESSION_DAYS = 365; // stay logged in on the child's device
const MAX_BODY = 1024 * 1024;
const MAX_LOGIN_FAILURES = 10; // per address, per window
const FAILURE_WINDOW_SEC = 15 * 60;

const fail = (status, message) => Object.assign(new Error(message), { status, expose: message });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha256(a), sha256(b));

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(pw, acct) {
  const got = crypto.scryptSync(pw, acct.salt, 64);
  const want = Buffer.from(acct.hash, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const tokenKey = (t) => sha256(t).toString('hex'); // only hashes of session tokens are stored

function cleanAttempt(a) {
  if (!a || typeof a !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
  const date = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  const id = str(a.id, 40);
  const itemId = str(a.itemId, 40);
  if (!/^[\w-]{6,40}$/.test(id) || !/^[\w-]{1,40}$/.test(itemId)) return null;
  const stars = int(a.stars, 0, 3), score = int(a.score, 0, 100), count = int(a.count, 1, 100);
  const startedAt = date(a.startedAt), finishedAt = date(a.finishedAt);
  if (stars === null || score === null || count === null || !startedAt || !finishedAt) return null;
  const questions = (Array.isArray(a.questions) ? a.questions.slice(0, 100) : []).map((q) => ({
    p: str(q && q.p, 60),
    answer: Number.isFinite(q && q.answer) ? q.answer : null,
    given: Array.isArray(q && q.given) ? q.given.filter(Number.isFinite).slice(0, 10) : [],
    firstTry: !!(q && q.firstTry),
    revealed: !!(q && q.revealed),
    ms: int(q && q.ms, 0, 36e5),
  }));
  return { id, itemId, startedAt, finishedAt, completed: !!a.completed, score, count, stars, questions };
}

async function readBody(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw fail(415, 'Expected JSON.');
  // On Vercel the body has usually been parsed already.
  let pre;
  try { pre = req.body; } catch (e) { throw fail(400, 'Bad JSON.'); }
  if (pre !== undefined) {
    if (typeof pre === 'string' || Buffer.isBuffer(pre)) {
      try { return JSON.parse(String(pre) || '{}'); } catch (e) { throw fail(400, 'Bad JSON.'); }
    }
    return pre || {};
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(fail(413, 'Too much data.')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(fail(400, 'Bad JSON.')); }
    });
    req.on('error', reject);
  });
}

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(data));
}

/**
 * @param store  storage backend (see store-file.js for the interface)
 * @param opts.setupCode         if set, creating the login requires this code
 * @param opts.requireSetupCode  refuse to create a login unless a setup code is configured (used on Vercel)
 * @param opts.trustProxy        trust X-Forwarded-For/-Proto (true on Vercel, which sets them; anyone can fake them otherwise)
 */
module.exports = function createApi(store, opts = {}) {
  const setupCode = opts.setupCode || '';
  const needCode = !!setupCode || !!opts.requireSetupCode;
  const trustProxy = !!opts.trustProxy;

  const forwarded = (req, h) => (trustProxy ? (req.headers[h] || '').split(',')[0].trim() : '');
  const isHttps = (req) => forwarded(req, 'x-forwarded-proto') === 'https' || !!req.socket?.encrypted;
  const cookie = (req, value, maxAge) => `mw_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`;
  const clientIp = (req) => (forwarded(req, 'x-forwarded-for') || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  function getToken(req) {
    const m = /(?:^|;\s*)mw_session=([a-f0-9]{64})/.exec(req.headers.cookie || '');
    return m ? m[1] : null;
  }
  async function isAuthed(req) {
    const t = getToken(req);
    if (!t) return false;
    const s = await store.getSession(tokenKey(t));
    return !!s && s.expires > Date.now();
  }
  async function startSession(req, res) {
    const t = crypto.randomBytes(32).toString('hex');
    await store.putSession(tokenKey(t), { created: new Date().toISOString(), expires: Date.now() + SESSION_DAYS * 864e5 });
    res.setHeader('Set-Cookie', cookie(req, t, SESSION_DAYS * 86400));
  }
  async function state() {
    const [stars, settings] = await Promise.all([store.getStars(), store.getSettings()]);
    return { stars, muted: !!(settings && settings.muted) };
  }

  async function route(req, res, name) {
    const r = `${req.method} ${name}`;

    if (r === 'GET me') {
      const [account, authed] = await Promise.all([store.getAccount(), isAuthed(req)]);
      return json(res, 200, {
        hasAccount: !!account, loggedIn: authed && !!account,
        username: authed && account ? account.username : null, setupCodeRequired: needCode,
      });
    }

    if (r === 'POST setup') {
      const b = await readBody(req);
      if (await store.getAccount()) throw fail(409, 'A login already exists. Please log in.');
      if (needCode && !setupCode) throw fail(503, 'Add a SETUP_CODE environment variable to this deployment first, then try again.');
      if (needCode) {
        if (await store.countFailures(clientIp(req)) >= MAX_LOGIN_FAILURES) throw fail(429, 'Too many tries. Please wait 15 minutes.');
        if (!safeEqual(typeof b.setupCode === 'string' ? b.setupCode.trim() : '', setupCode)) {
          await store.addFailure(clientIp(req), FAILURE_WINDOW_SEC);
          await sleep(800);
          throw fail(403, 'That setup code is not right.');
        }
      }
      const username = typeof b.username === 'string' ? b.username.trim() : '';
      const password = typeof b.password === 'string' ? b.password : '';
      if (!username || username.length > 40) throw fail(400, 'Please choose a username (up to 40 characters).');
      if (password.length < 8) throw fail(400, 'Password must be at least 8 characters.');
      const created = await store.setAccountIfNone({ username, ...hashPassword(password), createdAt: new Date().toISOString() });
      if (!created) throw fail(409, 'A login already exists. Please log in.');
      await startSession(req, res);
      return json(res, 200, { ok: true });
    }

    if (r === 'POST login') {
      const b = await readBody(req);
      const ip = clientIp(req);
      if (await store.countFailures(ip) >= MAX_LOGIN_FAILURES) throw fail(429, 'Too many tries. Please wait 15 minutes.');
      const account = await store.getAccount();
      const username = typeof b.username === 'string' ? b.username.trim() : '';
      const password = typeof b.password === 'string' ? b.password : '';
      if (!account || username !== account.username || !checkPassword(password, account)) {
        await store.addFailure(ip, FAILURE_WINDOW_SEC);
        await sleep(800); // slow down guessing
        throw fail(401, 'That username or password is not right.');
      }
      await startSession(req, res);
      return json(res, 200, { ok: true });
    }

    if (r === 'POST logout') {
      const t = getToken(req);
      if (t) await store.deleteSession(tokenKey(t));
      res.setHeader('Set-Cookie', cookie(req, '', 0));
      return json(res, 200, { ok: true });
    }

    if (!(await isAuthed(req)) || !(await store.getAccount())) throw fail(401, 'Please log in.');

    if (r === 'GET state') return json(res, 200, await state());

    if (r === 'POST attempts') {
      const b = await readBody(req);
      const list = (Array.isArray(b.attempts) ? b.attempts.slice(0, 500) : []).map(cleanAttempt).filter(Boolean);
      const added = list.length ? await store.addAttempts(list) : 0; // ids make retries safe
      return json(res, 200, { ...(await state()), added });
    }

    if (r === 'PUT settings') {
      const b = await readBody(req);
      await store.setSettings({ muted: !!b.muted });
      return json(res, 200, await state());
    }

    if (r === 'POST reset') {
      await readBody(req);
      await store.reset(new Date().toISOString()); // progress starts over; history is kept
      return json(res, 200, await state());
    }

    if (r === 'GET attempts') {
      const [attempts, resetAt, account] = await Promise.all([store.listAttempts(), store.getResetAt(), store.getAccount()]);
      return json(res, 200, { attempts, resetAt, username: account.username });
    }

    throw fail(404, 'Not found.');
  }

  // handle(req, res, 'me' | 'login' | 'attempts' | ...)
  return async function handle(req, res, name) {
    try {
      await route(req, res, name);
    } catch (e) {
      if (!e.status) console.error(e);
      if (!res.headersSent) json(res, e.status || 500, { error: e.expose || 'Something went wrong on the server.' });
    }
  };
};

module.exports.cleanAttempt = cleanAttempt;
