-- Math Whizz tables. Run this once in your Supabase project: SQL Editor -> New query -> paste -> Run.
-- Safe to run again; it won't delete anything.

-- Login, sessions, settings, reset time and login-attempt counters.
create table if not exists public.mw_kv (
  key        text primary key,
  value      jsonb not null,
  expires_at timestamptz
);

-- One row per lesson or Big Test played (the full question-by-question detail is in "data").
create table if not exists public.mw_attempts (
  id          text primary key,
  item_id     text not null,
  finished_at timestamptz not null,
  completed   boolean not null default false,
  stars       smallint not null default 0,
  data        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists mw_attempts_finished_at_idx on public.mw_attempts (finished_at);

-- Lock the tables down: no access with the public (anon) key or for Supabase Auth users.
-- Only the Math Whizz server, using the secret key, can read or write them.
alter table public.mw_kv enable row level security;
alter table public.mw_attempts enable row level security;
revoke all on public.mw_kv, public.mw_attempts from anon, authenticated;
grant select, insert, update, delete on public.mw_kv, public.mw_attempts to service_role;
