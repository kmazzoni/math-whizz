'use strict';
// Wraps the API for Vercel Functions. Each file in /api is one route, e.g. api/login.js -> /api/login.
const createApi = require('./core');
const chooseStore = require('./store');

let handle = null; // reused while the function stays warm

exports.route = (name) => async (req, res) => {
  if (!handle) {
    try {
      handle = createApi(chooseStore(), { setupCode: process.env.SETUP_CODE, requireSetupCode: true, trustProxy: true });
    } catch (e) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ error: e.message }));
    }
  }
  return handle(req, res, name);
};
