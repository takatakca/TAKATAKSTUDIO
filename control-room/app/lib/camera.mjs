// TAKATAK Control Room — the webcam recording of whoever is connected.
// The browser records the camera (MediaRecorder, WebM) and uploads a chunk
// every few seconds; chunks are appended to one file per login session in
// /recordings/webcam/<user>/<day>/.

import { appendFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

export const MAX_CHUNK_BYTES = 8 * 1024 * 1024;

function stamp(now) {
  return new Date(now).toISOString().replace(/[:.]/g, "-");
}

export async function appendCameraChunk(db, recordingsDir, me, chunk, now = Date.now()) {
  if (!chunk.length) return { ok: false, status: 400, message: "Empty chunk." };
  if (chunk.length > MAX_CHUNK_BYTES) return { ok: false, status: 413, message: "Chunk too large." };
  const day = new Date(now).toISOString().slice(0, 10);
  const candidate = join("webcam", me.username, day, `${stamp(now)}_${me.idHash.slice(0, 8)}.webm`);
  // One file per session: the first chunk inserts the row, later chunks reuse its file.
  await db.query(
    `INSERT INTO camera (session_hash, username, file, started_at, last_chunk_at, bytes)
     VALUES ($1, $2, $3, $4, $4, 0) ON CONFLICT (session_hash) DO NOTHING`,
    [me.idHash, me.username, candidate, now],
  );
  const row = await db.one("SELECT file FROM camera WHERE session_hash = $1", [me.idHash]);
  const absolute = join(recordingsDir, row.file);
  mkdirSync(join(absolute, ".."), { recursive: true });
  appendFileSync(absolute, chunk);
  await db.query("UPDATE camera SET last_chunk_at = GREATEST(last_chunk_at, $1), bytes = bytes + $2 WHERE session_hash = $3", [
    now,
    chunk.length,
    me.idHash,
  ]);
  return { ok: true };
}

/** Lists recordings (screens + webcam), newest first, as paths relative to the recordings dir. */
export function listRecordings(recordingsDir, limit = 500) {
  const out = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "control") walk(full);
      } else if (/\.(mp4|webm)$/.test(entry.name)) {
        const info = statSync(full);
        out.push({ path: relative(recordingsDir, full).split(sep).join("/"), bytes: info.size, modifiedAt: info.mtimeMs });
      }
    }
  };
  walk(recordingsDir);
  return out.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, limit);
}

/** Resolves a recording path inside the recordings dir, or null (no traversal). */
export function safeRecordingPath(recordingsDir, requested) {
  if (typeof requested !== "string" || !/^(screens|webcam)\/[A-Za-z0-9._/-]+\.(mp4|webm)$/.test(requested)) return null;
  const root = resolve(recordingsDir);
  const full = resolve(root, requested);
  return full.startsWith(root + sep) ? full : null;
}
