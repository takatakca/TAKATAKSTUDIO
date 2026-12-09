import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { appendCameraChunk, listRecordings, safeRecordingPath } from "../lib/camera.mjs";
import {
  canUseScreen,
  ensureScreens,
  heartbeatScreen,
  listScreens,
  markerPath,
  releaseScreen,
  setAdminLock,
  sweepStaleLocks,
  takeScreen,
} from "../lib/screens.mjs";
import { setup } from "./helpers.mjs";

const sheroz = { username: "sheroz", idHash: "a".repeat(64) };
const abdullah = { username: "abdullah", idHash: "b".repeat(64) };
const takatak = { username: "takatak", idHash: "c".repeat(64) };

async function room() {
  const ctx = await setup();
  await ensureScreens(ctx.db, ctx.config.screenCount);
  return ctx;
}

test("taking a screen needs a live camera; it starts the recording marker", async () => {
  const ctx = await room();
  const t = 1_000_000;
  assert.equal((await takeScreen(ctx.db, ctx.config, sheroz, 1, t)).status, 412);
  await appendCameraChunk(ctx.db, ctx.config.recordingsDir, sheroz, Buffer.from("webm"), t);
  assert.equal((await takeScreen(ctx.db, ctx.config, sheroz, 1, t)).ok, true);
  assert.equal(readFileSync(markerPath(ctx.config.recordingsDir, 1), "utf8").trim(), "sheroz");
  assert.equal(await canUseScreen(ctx.db, ctx.config, sheroz, 1, t), false, "lock alone is not consent");
  await ctx.db.query("INSERT INTO recording_consent (session_hash,username,policy_version,camera,screen,updated_at) VALUES ($1,$2,$3,true,true,$4)", [sheroz.idHash,sheroz.username,"2026-12-09",t]);
  assert.equal(await canUseScreen(ctx.db, ctx.config, sheroz, 1, t), true);
  await ctx.db.query("UPDATE recording_consent SET screen=false WHERE session_hash=$1",[sheroz.idHash]);
  assert.equal(await canUseScreen(ctx.db, ctx.config, sheroz, 1, t), false, "revocation denies access even with a stale lock");
  assert.equal((await takeScreen(ctx.db, ctx.config, sheroz, 7, t)).status, 404);

  await appendCameraChunk(ctx.db, ctx.config.recordingsDir, abdullah, Buffer.from("webm"), t);
  const busy = await takeScreen(ctx.db, ctx.config, abdullah, 1, t);
  assert.equal(busy.status, 409);
  assert.match(busy.message, /sheroz/);
  assert.equal(await canUseScreen(ctx.db, ctx.config, abdullah, 1, t), false, "only the holder reaches the screen");
  const view = await listScreens(ctx.db, ctx.config, abdullah, t);
  assert.equal(view[0].holder, "sheroz");
  assert.equal(view[0].mine, false);
  assert.equal(view.length, 6);
});

test("losing the camera or the heartbeat frees the screen and stops the recording", async () => {
  const ctx = await room();
  const t = 1_000_000;
  await appendCameraChunk(ctx.db, ctx.config.recordingsDir, sheroz, Buffer.from("x"), t);
  await takeScreen(ctx.db, ctx.config, sheroz, 2, t);
  assert.equal((await heartbeatScreen(ctx.db, ctx.config, sheroz, 2, t + 30_000)).ok, true);
  const noCamera = await heartbeatScreen(ctx.db, ctx.config, sheroz, 2, t + 60_000);
  assert.equal(noCamera.status, 412);
  assert.equal(existsSync(markerPath(ctx.config.recordingsDir, 2)), false);

  await appendCameraChunk(ctx.db, ctx.config.recordingsDir, sheroz, Buffer.from("x"), t + 61_000);
  await takeScreen(ctx.db, ctx.config, sheroz, 3, t + 61_000);
  assert.equal(await sweepStaleLocks(ctx.db, ctx.config, t + 61_000 + 120_000), 1, "no heartbeat for 90 s");
  assert.equal(existsSync(markerPath(ctx.config.recordingsDir, 3)), false);
  assert.equal(await canUseScreen(ctx.db, ctx.config, sheroz, 3, t + 200_000), false);
  const events = (await ctx.db.many("SELECT type FROM events ORDER BY id")).map((e) => e.type);
  assert.ok(events.includes("screen.camera_lost") && events.includes("screen.expired"));
});

test("release, forced release and administrator lock", async () => {
  const ctx = await room();
  const t = 1_000_000;
  for (const who of [sheroz, abdullah]) await appendCameraChunk(ctx.db, ctx.config.recordingsDir, who, Buffer.from("x"), t);
  await takeScreen(ctx.db, ctx.config, sheroz, 4, t);
  assert.equal((await releaseScreen(ctx.db, ctx.config, abdullah, 4, { now: t })).status, 403);
  assert.equal((await releaseScreen(ctx.db, ctx.config, takatak, 4, { force: true, now: t })).ok, true);
  assert.equal(await canUseScreen(ctx.db, ctx.config, sheroz, 4, t), false);
  await setAdminLock(ctx.db, ctx.config, takatak, 5, true, t);
  assert.equal((await takeScreen(ctx.db, ctx.config, abdullah, 5, t)).status, 423);
  await setAdminLock(ctx.db, ctx.config, takatak, 5, false, t);
  assert.equal((await takeScreen(ctx.db, ctx.config, abdullah, 5, t)).ok, true);
});

test("webcam chunks append to one file per session; recording paths cannot escape", async () => {
  const ctx = await room();
  const t = Date.UTC(2026, 10, 6, 12);
  await appendCameraChunk(ctx.db, ctx.config.recordingsDir, sheroz, Buffer.from("part1"), t);
  await appendCameraChunk(ctx.db, ctx.config.recordingsDir, sheroz, Buffer.from("part2"), t + 5000);
  const files = listRecordings(ctx.config.recordingsDir);
  assert.equal(files.length, 1);
  assert.match(files[0].path, /^webcam\/sheroz\/2026-11-06\/.+\.webm$/);
  assert.equal(readFileSync(safeRecordingPath(ctx.config.recordingsDir, files[0].path), "utf8"), "part1part2");
  assert.equal((await appendCameraChunk(ctx.db, ctx.config.recordingsDir, sheroz, Buffer.alloc(0), t)).status, 400);
  for (const bad of ["../data/control-room.sqlite3", "webcam/../../etc/passwd.webm", "/etc/passwd", "control/screen-1.active", "screens/a.txt"]) {
    assert.equal(safeRecordingPath(ctx.config.recordingsDir, bad), null, bad);
  }
});

test("PostgreSQL screen release, camera loss, expiry, admin lock and handover revoke leases", async () => {
  const {publishLease,readLease}=await import("../lib/lease-store.mjs");
  const {db,config}=await room();
  const t=1000000, bootNonce="a".repeat(64),generation="b".repeat(64);
  const seed=(screen,now)=>assert.ok(publishLease(config.recordingsDir,{screen,bootNonce,generation,now,authorized:true}));
  const absent=(screen,now)=>assert.equal(readLease(config.recordingsDir,{screen,bootNonce,now}),null);
  const cfg={...config,cameraRequired:false};
  for(const screen of [1,2,3,4]) assert.ok((await takeScreen(db,cfg,sheroz,screen,t)).ok);
  seed(1,t); await releaseScreen(db,cfg,sheroz,1,{now:t}); absent(1,t);
  seed(2,t); await setAdminLock(db,cfg,takatak,2,true,t); absent(2,t);
  const later=t+cfg.lockTimeoutSeconds*1000+1;
  seed(3,later); assert.ok((await takeScreen(db,cfg,abdullah,3,later)).ok); absent(3,later);
  seed(4,later); await sweepStaleLocks(db,cfg,later); absent(4,later);
  assert.ok((await takeScreen(db,cfg,sheroz,5,later)).ok);
  seed(5,later);
  assert.equal((await heartbeatScreen(db,{...cfg,cameraRequired:true},sheroz,5,later)).status,412);
  absent(5,later);
});
