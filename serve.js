'use strict';
// Math Whizz on your own computer: serves the app and saves progress behind one family login.
//   node serve.js
// Progress goes to data/db.json, or to Supabase if SUPABASE_URL and SUPABASE_SECRET_KEY are set.
// (On Vercel this file isn't used; the files in /api do the same job.)
// No packages to install: this only uses what ships with Node.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const createApi = require('./lib/core');
const chooseStore = require('./lib/store');

const PORT = Number(process.env.PORT) || 5173;
const HOST = process.env.HOST || '0.0.0.0'; // all network cards, so devices on your home Wi-Fi can connect
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const SECURITY_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

let store;
try {
  store = chooseStore();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
const handleApi = createApi(store, { setupCode: process.env.SETUP_CODE });

// Only files in /public are ever served.
const pages = new Map(fs.readdirSync(PUBLIC).filter((f) => TYPES[path.extname(f)]).map((f) => [`/${f}`, f]));
pages.set('/', 'index.html');
pages.set('/parent', 'parent.html');

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const api = /^\/api\/([a-z]+)$/.exec(pathname);
  if (api) return handleApi(req, res, api[1]);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SECURITY_HEADERS); return res.end(); }
  const file = pages.get(pathname);
  if (!file) { res.writeHead(404, SECURITY_HEADERS); return res.end('Not found'); }
  fs.readFile(path.join(PUBLIC, file), (err, data) => {
    if (err) { res.writeHead(500, SECURITY_HEADERS); return res.end('Could not read file'); }
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

server.listen(PORT, HOST, () => {
  const lan = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${PORT}`);
  console.log(`Math Whizz running at http://localhost:${PORT}`);
  if (HOST === '0.0.0.0' && lan.length) console.log(`On your home Wi-Fi: ${lan.join('  ')}`);
  console.log(`Progress is saved in: ${store.name}`);
});
