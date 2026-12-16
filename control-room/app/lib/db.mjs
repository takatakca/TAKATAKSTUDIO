// TAKATAK Control Room — PostgreSQL store (self-hosted PostgreSQL on Coolify).
// Holds the 3 accounts, sessions, screen locks, the journal and notes.
// Passwords are scrypt hashes; session and setup tokens are stored hashed.
//
// 2026-12-05 — Taktak: moved from SQLite (node:sqlite) to PostgreSQL. Owner
// rule: PostgreSQL on Coolify only, never MongoDB. Times stay epoch
// milliseconds (BIGINT) so the application logic is unchanged.

import { createPool } from "./pg.mjs";

export const SCHEMA_VERSION = 3;

const MIGRATIONS = [
  // 1 — initial schema (same tables and columns as the former SQLite store).
  `
CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  email TEXT,
  phone TEXT,
  pass_hash TEXT,
  setup_hash TEXT,
  setup_expires BIGINT,
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_setup_hash ON users(setup_hash) WHERE setup_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS pending_logins (
  id_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  code_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS sessions_username ON sessions(username);
CREATE TABLE IF NOT EXISTS locks (
  screen INTEGER PRIMARY KEY,
  username TEXT,
  session_hash TEXT,
  acquired_at BIGINT,
  heartbeat_at BIGINT,
  admin_locked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS camera (
  session_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  file TEXT NOT NULL,
  started_at BIGINT NOT NULL,
  last_chunk_at BIGINT NOT NULL,
  bytes BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY,
  at BIGINT NOT NULL,
  username TEXT,
  screen INTEGER,
  type TEXT NOT NULL,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS notes (
  id BIGSERIAL PRIMARY KEY,
  at BIGINT NOT NULL,
  username TEXT NOT NULL,
  screen INTEGER,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_at ON events(at);
CREATE INDEX IF NOT EXISTS notes_at ON notes(at);
 `,
  `
CREATE TABLE IF NOT EXISTS recording_consent (
  session_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  camera BOOLEAN NOT NULL DEFAULT FALSE,
  screen BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS privacy_requests (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('access','correction','deletion','withdrawal')),
  detail TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);
 `,
  `
ALTER TABLE privacy_requests DROP CONSTRAINT IF EXISTS privacy_requests_kind_check;
ALTER TABLE privacy_requests ADD CONSTRAINT privacy_requests_kind_check CHECK (kind IN ('access','correction','deletion','withdrawal','objection','portability'));
ALTER TABLE privacy_requests ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
ALTER TABLE privacy_requests ADD COLUMN IF NOT EXISTS reviewed_at BIGINT;
ALTER TABLE privacy_requests ADD COLUMN IF NOT EXISTS review_note TEXT;
`,
];

/**
 * Opens the pool and applies pending migrations (one transaction each, guarded
 * by an advisory lock so two starting containers never migrate at once).
 */
export async function openDb(databaseUrl, { max = 5 } = {}) {
  if (!databaseUrl) throw new Error("DATABASE_URL is required (PostgreSQL).");
  const db = createPool(databaseUrl, { max });
  await migrate(db);
  return db;
}

export async function migrate(db) {
  await db.tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(7401202612)");
    await c.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at BIGINT NOT NULL)");
    const done = new Set((await c.many("SELECT version FROM schema_migrations")).map((r) => r.version));
    for (let i = 0; i < MIGRATIONS.length; i += 1) {
      const version = i + 1;
      if (done.has(version)) continue;
      await c.exec(MIGRATIONS[i]);
      await c.query("INSERT INTO schema_migrations (version, applied_at) VALUES ($1, $2)", [version, Date.now()]);
    }
  });
}

/** Runs fn(client) inside one transaction. */
export function tx(db, fn) {
  return db.tx(fn);
}

export async function logEvent(db, { username = null, screen = null, type, detail = null, now = Date.now() }) {
  await db.query("INSERT INTO events (at, username, screen, type, detail) VALUES ($1, $2, $3, $4, $5)", [
    now,
    username,
    screen,
    type,
    detail === null ? null : String(detail).slice(0, 500),
  ]);
}
