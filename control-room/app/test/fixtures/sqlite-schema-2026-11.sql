-- Control Room SQLite schema as shipped before 2026-12-05 (fixture for the import test).
CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  email TEXT,
  phone TEXT,
  pass_hash TEXT,
  setup_hash TEXT,
  setup_expires INTEGER,
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_logins (
  id_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  code_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT,
  user_agent TEXT
);
CREATE TABLE IF NOT EXISTS locks (
  screen INTEGER PRIMARY KEY,
  username TEXT,
  session_hash TEXT,
  acquired_at INTEGER,
  heartbeat_at INTEGER,
  admin_locked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS camera (
  session_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  file TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  last_chunk_at INTEGER NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  username TEXT,
  screen INTEGER,
  type TEXT NOT NULL,
  detail TEXT
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  username TEXT NOT NULL,
  screen INTEGER,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_at ON events(at);
CREATE INDEX IF NOT EXISTS notes_at ON notes(at);
