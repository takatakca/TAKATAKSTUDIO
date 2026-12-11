// TAKATAK Control Room — erasing one account's personal information after an
// accepted deletion request (Québec Law 25). Run by the owner from the admin
// command line only; never from the web.
//
// What goes: the account (email, phone, password hash), sessions, notes,
// consent rows, camera recordings and that person's screen recordings still
// on the server. What stays, without the name: journal lines (the account name
// is replaced by an alias, details are cleared) so the access history of the
// shared screens remains coherent, and the privacy requests themselves, kept
// as proof that the request was handled.
// Archives already moved to Google Drive are NOT reachable from here: the
// function returns the folders to delete there.
//
// Signed: Taktak — 2026-12-11

import { createHash } from "node:crypto";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import { normalizeUsername } from "./auth.mjs";
import { removeMarker } from "./screens.mjs";

function screenFilesOf(recordingsDir, username) {
  const root = join(recordingsDir, "screens");
  const found = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      // Recorder file names end with _<account>.mp4 (see screen/…/svc-recorder/run).
      else if (entry.isFile() && entry.name.endsWith(`_${username}.mp4`)) found.push(full);
    }
  };
  walk(root);
  return found;
}

export async function eraseAccount(db, config, username, { actor = "admin-cli", requestId = null, now = Date.now() } = {}) {
  const name = normalizeUsername(username);
  if (!name) throw new Error("Unknown account.");
  const alias = `supprime-${createHash("sha256").update(`${name}:${now}`).digest("hex").slice(0, 10)}`;

  const counts = await db.tx(async (c) => {
    const user = await c.one("SELECT username FROM users WHERE username = $1 FOR UPDATE", [name]);
    if (!user) throw new Error(`Account ${name} holds no data (not prepared or already erased).`);
    const held = await c.many("SELECT screen FROM locks WHERE username = $1 FOR UPDATE", [name]);
    await c.query("UPDATE locks SET username = NULL, session_hash = NULL, acquired_at = NULL, heartbeat_at = NULL WHERE username = $1", [name]);
    for (const row of held) removeMarker(config.recordingsDir, row.screen);
    const result = {
      sessions: (await c.query("DELETE FROM sessions WHERE username = $1", [name])).rowCount,
      pendingLogins: (await c.query("DELETE FROM pending_logins WHERE username = $1", [name])).rowCount,
      consentRows: (await c.query("DELETE FROM recording_consent WHERE username = $1", [name])).rowCount,
      notes: (await c.query("DELETE FROM notes WHERE username = $1", [name])).rowCount,
      cameraRows: (await c.query("DELETE FROM camera WHERE username = $1", [name])).rowCount,
      journalLinesAnonymized: (await c.query("UPDATE events SET username = $2, detail = NULL WHERE username = $1", [name, alias])).rowCount,
    };
    // Other people's journal lines can quote the name ("was sheroz"): clear those details too.
    await c.query("UPDATE events SET detail = NULL WHERE detail IS NOT NULL AND position($1 in detail) > 0", [name]);
    await c.query("UPDATE privacy_requests SET username = $2, detail = '' WHERE username = $1", [name, alias]);
    if (requestId !== null) {
      await c.query(
        "UPDATE privacy_requests SET status = 'resolved', reviewed_by = $2, reviewed_at = $3, review_note = COALESCE(NULLIF(review_note, ''), 'Renseignements supprimés.') WHERE id = $1 AND username = $4",
        [requestId, actor, now, alias],
      );
    }
    await c.query("DELETE FROM users WHERE username = $1", [name]);
    await c.query("INSERT INTO events (at, username, type, detail) VALUES ($1, $2, 'privacy.account_erased', $3)", [now, actor, alias]);
    return result;
  });

  // Files go after the database commit: a crash here leaves files to remove on a
  // second run, never a deleted file with live database rows pointing at it.
  let files = 0;
  let bytes = 0;
  const webcamDir = join(config.recordingsDir, "webcam", name);
  const count = (path) => {
    const info = statSync(path);
    if (info.isDirectory()) for (const entry of readdirSync(path)) count(join(path, entry));
    else {
      files += 1;
      bytes += info.size;
    }
  };
  if (existsSync(webcamDir)) {
    count(webcamDir);
    rmSync(webcamDir, { recursive: true, force: true });
  }
  for (const file of screenFilesOf(config.recordingsDir, name)) {
    count(file);
    rmSync(file, { force: true });
  }
  return {
    account: name,
    alias,
    ...counts,
    recordingFilesDeleted: files,
    recordingBytesDeleted: bytes,
    driveArchive: { webcamFolder: `webcam/${name}`, screenFilePattern: `screens/**/*_${name}.mp4` },
  };
}

/** Deletes leftover recording files of an account that no longer exists (second run after a crash). */
export function eraseLeftoverFiles(config, username) {
  const name = normalizeUsername(username);
  if (!name) throw new Error("Unknown account.");
  const webcamDir = join(config.recordingsDir, "webcam", name);
  let removed = 0;
  if (existsSync(webcamDir)) {
    rmSync(webcamDir, { recursive: true, force: true });
    removed += 1;
  }
  for (const file of screenFilesOf(config.recordingsDir, name)) {
    rmSync(file, { force: true });
    removed += 1;
  }
  return removed;
}
