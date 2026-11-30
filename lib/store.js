'use strict';
// Picks where progress is saved:
//   SUPABASE_URL + SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) set -> Supabase
//   otherwise -> data/db.json on this computer (not allowed on Vercel, which has no lasting disk)
const path = require('path');

module.exports = function chooseStore() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return require('./store-supabase')(url, key);
  if (url || key) throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).');
  if (process.env.VERCEL) {
    throw new Error('Math Whizz is not connected to a database yet. Add SUPABASE_URL and SUPABASE_SECRET_KEY in the Vercel project settings, then redeploy.');
  }
  return require('./store-file')(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
};
