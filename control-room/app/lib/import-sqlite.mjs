// TAKATAK Control Room — one-time import of a former SQLite store into PostgreSQL.
// Used once if a control-room.sqlite3 file from before 2026-12-05 exists.
// Copies every table in one transaction; refuses to run if PostgreSQL already
// holds accounts, sessions, journal or notes (no silent merge, no overwrite).
//
// Signed: Taktak — 2026-12-05

import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const TABLES = {
  users: ["username", "email", "phone", "pass_hash", "setup_hash", "setup_expires", "failed", "locked_until", "created_at"],
  pending_logins: ["id_hash", "username", "code_hash", "attempts", "expires_at"],
  sessions: ["id_hash", "username", "created_at", "expires_at", "ip", "user_agent"],
  locks: ["screen", "username", "session_hash", "acquired_at", "heartbeat_at", "admin_locked"],
  camera: ["session_hash", "username", "file", "started_at", "last_chunk_at", "bytes"],
  events: ["id", "at", "username", "screen", "type", "detail"],
  notes: ["id", "at", "username", "screen", "text"],
  settings: ["key", "value", "updated_by", "updated_at"],
};

export async function importSqlite(db, file) {
  if (!existsSync(file)) throw new Error(`SQLite file not found: ${file}`);
  const source = new DatabaseSync(file, { readOnly: true });
  try {
    return await db.tx(async (c) => {
      for (const table of ["users", "sessions", "events", "notes", "camera", "settings"]) {
        const { n } = await c.one(`SELECT count(*)::int AS n FROM ${table}`);
        if (n > 0) throw new Error(`PostgreSQL table ${table} already has ${n} rows: import refused (no merge).`);
      }
      const counts = {};
      for (const [table, columns] of Object.entries(TABLES)) {
        const exists = source.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
        if (!exists) {
          counts[table] = 0;
          continue;
        }
        const rows = source.prepare(`SELECT ${columns.join(", ")} FROM ${table}`).all();
        const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
        const conflict = table === "locks" ? " ON CONFLICT (screen) DO UPDATE SET username = excluded.username, session_hash = excluded.session_hash, acquired_at = excluded.acquired_at, heartbeat_at = excluded.heartbeat_at, admin_locked = excluded.admin_locked" : "";
        for (const row of rows) {
          await c.query(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})${conflict}`, columns.map((col) => row[col] ?? null));
        }
        counts[table] = rows.length;
      }
      // Keep BIGSERIAL counters after the imported ids.
      for (const table of ["events", "notes"]) {
        await c.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 1), (SELECT COUNT(*) > 0 FROM ${table}))`);
      }
      await c.query("INSERT INTO events (at, username, type, detail) VALUES ($1, 'admin-cli', 'admin.sqlite_imported', $2)", [
        Date.now(),
        JSON.stringify(counts),
      ]);
      return counts;
    });
  } finally {
    source.close();
  }
}
