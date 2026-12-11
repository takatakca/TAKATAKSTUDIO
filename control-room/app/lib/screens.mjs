// TAKATAK Control Room — screen locks, camera presence and recording markers.
//
// One person controls a screen at a time. Taking a screen needs a live camera
// (when CAMERA_REQUIRED) and writes a marker file the screen's recorder watches:
// while the marker exists, the screen container records its display to
// /recordings/screens. A lock without a heartbeat expires and is released.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { logEvent, tx } from "./db.mjs";
import { revokeLease } from "./lease-store.mjs";

export function markerPath(recordingsDir, screen) {
  return join(recordingsDir, "control", `screen-${screen}.active`);
}

function writeMarker(recordingsDir, screen, username) {
  mkdirSync(join(recordingsDir, "control"), { recursive: true });
  writeFileSync(markerPath(recordingsDir, screen), `${username}\n`);
}

export function removeMarker(recordingsDir, screen) {
  revokeLease(recordingsDir, screen);
  rmSync(markerPath(recordingsDir, screen), { force: true });
}

export async function ensureScreens(db, count) {
  for (let n = 1; n <= count; n += 1) await db.query("INSERT INTO locks (screen) VALUES ($1) ON CONFLICT (screen) DO NOTHING", [n]);
}

export async function cameraLive(db, sessionHash, timeoutSeconds, now = Date.now()) {
  const row = await db.one("SELECT last_chunk_at FROM camera WHERE session_hash = $1", [sessionHash]);
  return Boolean(row && now - row.last_chunk_at <= timeoutSeconds * 1000);
}

function isFresh(lock, timeoutSeconds, now) {
  return Boolean(lock?.username && lock.heartbeat_at && now - lock.heartbeat_at <= timeoutSeconds * 1000);
}

export async function listScreens(db, config, me, now = Date.now()) {
  const rows = await db.many("SELECT * FROM locks WHERE screen <= $1 ORDER BY screen", [config.screenCount]);
  return rows.map((lock) => {
    const held = isFresh(lock, config.lockTimeoutSeconds, now);
    return {
      screen: lock.screen,
      adminLocked: Boolean(lock.admin_locked),
      holder: held ? lock.username : null,
      mine: held && lock.session_hash === me.idHash,
      since: held ? lock.acquired_at : null,
    };
  });
}

export async function takeScreen(db, config, me, screen, now = Date.now()) {
  if (!Number.isInteger(screen) || screen < 1 || screen > config.screenCount) return { ok: false, status: 404, message: "Unknown screen." };
  if (config.cameraRequired && !(await cameraLive(db, me.idHash, config.cameraTimeoutSeconds, now))) {
    return { ok: false, status: 412, message: "Turn on your camera first: every session is recorded." };
  }
  return tx(db, async (c) => {
    // FOR UPDATE: two people clicking the same screen at once are serialized; one wins.
    const lock = await c.one("SELECT * FROM locks WHERE screen = $1 FOR UPDATE", [screen]);
    if (!lock) return { ok: false, status: 404, message: "Unknown screen." };
    if (lock.admin_locked) return { ok: false, status: 423, message: "This screen is locked by the administrator." };
    if (isFresh(lock, config.lockTimeoutSeconds, now) && lock.session_hash !== me.idHash) {
      return { ok: false, status: 409, message: `${lock.username} is working on this screen.` };
    }
    const renewing = lock.session_hash === me.idHash && isFresh(lock, config.lockTimeoutSeconds, now);
    await c.query("UPDATE locks SET username = $1, session_hash = $2, acquired_at = $3, heartbeat_at = $4 WHERE screen = $5", [
      me.username,
      me.idHash,
      renewing ? lock.acquired_at : now,
      now,
      screen,
    ]);
    if (!renewing) {
      revokeLease(config.recordingsDir, screen);
      writeMarker(config.recordingsDir, screen, me.username);
      await logEvent(c, { username: me.username, screen, type: "screen.taken", now });
    }
    return { ok: true };
  });
}

export async function heartbeatScreen(db, config, me, screen, now = Date.now()) {
  const lock = await db.one("SELECT * FROM locks WHERE screen = $1", [screen]);
  if (!lock || lock.session_hash !== me.idHash || !isFresh(lock, config.lockTimeoutSeconds, now)) {
    return { ok: false, status: 409, message: "You no longer control this screen." };
  }
  if (config.cameraRequired && !(await cameraLive(db, me.idHash, config.cameraTimeoutSeconds, now))) {
    await releaseScreen(db, config, me, screen, { reason: "camera_lost", now });
    return { ok: false, status: 412, message: "Your camera stopped. The screen was released." };
  }
  // Only extends the lock if it is still this session's (no resurrection after a force release).
  const updated = await db.query("UPDATE locks SET heartbeat_at = $1 WHERE screen = $2 AND session_hash = $3", [now, screen, me.idHash]);
  if (updated.rowCount !== 1) return { ok: false, status: 409, message: "You no longer control this screen." };
  return { ok: true };
}

export async function releaseScreen(db, config, me, screen, { force = false, reason = "released", now = Date.now() } = {}) {
  return tx(db, async (c) => {
    const lock = await c.one("SELECT * FROM locks WHERE screen = $1 FOR UPDATE", [screen]);
    if (!lock?.username) return { ok: true };
    if (!force && lock.session_hash !== me.idHash) return { ok: false, status: 403, message: "Only the person on the screen can release it." };
    await c.query("UPDATE locks SET username = NULL, session_hash = NULL, acquired_at = NULL, heartbeat_at = NULL WHERE screen = $1", [screen]);
    removeMarker(config.recordingsDir, screen);
    await logEvent(c, {
      username: me.username,
      screen,
      type: force ? "screen.force_released" : `screen.${reason}`,
      detail: force ? `was ${lock.username}` : null,
      now,
    });
    return { ok: true };
  });
}

export async function setAdminLock(db, config, me, screen, locked, now = Date.now()) {
  if (locked) await releaseScreen(db, config, me, screen, { force: true, now });
  await db.query("UPDATE locks SET admin_locked = $1 WHERE screen = $2", [locked ? 1 : 0, screen]);
  await logEvent(db, { username: me.username, screen, type: locked ? "screen.admin_locked" : "screen.admin_unlocked", now });
  return { ok: true };
}

/** Releases locks without a heartbeat (closed tab, lost network) and removes their markers. */
export async function sweepStaleLocks(db, config, now = Date.now()) {
  const cutoff = now - config.lockTimeoutSeconds * 1000;
  const stale = await db.many("SELECT screen, username FROM locks WHERE username IS NOT NULL AND (heartbeat_at IS NULL OR heartbeat_at < $1)", [cutoff]);
  let released = 0;
  for (const lock of stale) {
    const done = await tx(db, async (c) => {
      // Re-checked under the row lock: a heartbeat that arrived meanwhile keeps the screen.
      const row = await c.one(
        `UPDATE locks SET username = NULL, session_hash = NULL, acquired_at = NULL, heartbeat_at = NULL
         WHERE screen = $1 AND username IS NOT NULL AND (heartbeat_at IS NULL OR heartbeat_at < $2) RETURNING screen`,
        [lock.screen, cutoff],
      );
      if (!row) return false;
      removeMarker(config.recordingsDir, lock.screen);
      await logEvent(c, { username: lock.username, screen: lock.screen, type: "screen.expired", now });
      return true;
    });
    if (done) released += 1;
  }
  // A marker must never outlive its lock (crash between DB and file writes).
  const held = new Set((await db.many("SELECT screen FROM locks WHERE username IS NOT NULL")).map((r) => r.screen));
  for (let n = 1; n <= config.screenCount; n += 1) {
    if (!held.has(n)) removeMarker(config.recordingsDir, n);
  }
  return released;
}

/** The screen a session may reach through the proxy, or null. */
export async function canUseScreen(db, config, me, screen, now = Date.now()) {
  const consent = await db.one("SELECT camera, screen FROM recording_consent WHERE session_hash=$1 AND policy_version='2026-12-09'", [me.idHash]);
  if (consent?.screen !== true || (config.cameraRequired && consent?.camera !== true)) return false;
  const lock = await db.one("SELECT * FROM locks WHERE screen = $1", [screen]);
  return Boolean(lock && !lock.admin_locked && lock.session_hash === me.idHash && isFresh(lock, config.lockTimeoutSeconds, now));
}
