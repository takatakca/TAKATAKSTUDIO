// Law 25 behaviour: policy page, consent proof, access/portability export,
// and the recorder's lease check. Real PostgreSQL. Signed: Taktak — 2026-12-09
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { completeSetup, finishLogin, prepareAccount, startLogin } from "../lib/auth.mjs";
import { newBootIdentity, refreshRecordingLease } from "../lib/lease-coordinator.mjs";
import { publishLease, revokeLease } from "../lib/lease-store.mjs";
import { POLICY_VERSION } from "../lib/privacy.mjs";
import { createServer } from "../server.mjs";
import { setup } from "./helpers.mjs";

const PASSWORD = "a-long-family-password";
const LEASE_CHECK = fileURLToPath(new URL("../../screen/root/usr/local/bin/takatak-lease.mjs", import.meta.url));

async function start(env = {}) {
  const ctx = await setup({ CAMERA_REQUIRED: "true", ...env });
  const app = await createServer({ config: ctx.config, db: ctx.db, sms: ctx.sms });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${app.address().port}`;
  const login = async (username, phone) => {
    const token = await prepareAccount(ctx.db, { username, email: `${username}@example.test`, phone });
    await completeSetup(ctx.db, { token, password: PASSWORD });
    const step = await startLogin(ctx.db, ctx.sms, { username, password: PASSWORD });
    const done = await finishLogin(ctx.db, ctx.sms, { pendingId: step.pendingId, code: ctx.codes.at(-1), sessionHours: 12 });
    return { cookie: `cr_session=${done.sessionId}`, origin: base, "content-type": "application/json" };
  };
  return { ...ctx, app, base, login };
}

test("policy page: FR and EN, named privacy officer and contact from configuration, no placeholder left", async () => {
  const t = await start({ PRIVACY_OFFICER_CONTACT: "vieprivee@example.test", ARCHIVE_RETENTION_MONTHS: "12" });
  try {
    const response = await fetch(`${t.base}/privacy`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<section lang="fr">/);
    assert.match(html, /<section lang="en">/);
    assert.equal(html.split("Pierre Lévesque").length - 1, 2, "officer named in both languages");
    assert.equal(html.split("vieprivee@example.test").length - 1, 2);
    assert.match(html, /pendant 12 mois/);
    assert.match(html, /for 12 months/);
    assert.match(html, new RegExp(`Version ${POLICY_VERSION}`));
    assert.doesNotMatch(html, /\{\{/);
    assert.doesNotMatch(html, /provisoire|Draft/i);
    for (const page of ["/login", "/setup"]) assert.match(await (await fetch(t.base + page)).text(), /href="\/privacy"/, page);
  } finally {
    t.app.close();
  }
});

test("policy page escapes the configured contact and says so when it is not confirmed yet", async () => {
  const t = await start({ PRIVACY_OFFICER_CONTACT: "<script>x</script>" });
  try {
    const html = await (await fetch(`${t.base}/privacy`)).text();
    assert.doesNotMatch(html, /<script>x<\/script>/);
    assert.match(html, /&lt;script&gt;x/);
  } finally {
    t.app.close();
  }
  const u = await start();
  try {
    assert.match(await (await fetch(`${u.base}/privacy`)).text(), /coordonnées à confirmer avant la mise en service/);
  } finally {
    u.app.close();
  }
});

test("consent: nothing accepted by default; every decision is kept as dated proof; camera upload refused without it", async () => {
  const t = await start();
  try {
    const me = await t.login("sheroz", "+15145550100");
    const before = await (await fetch(`${t.base}/api/consent`, { headers: me })).json();
    assert.deepEqual([before.camera, before.screen, before.decided, before.version], [false, false, false, POLICY_VERSION]);
    const upload = () => fetch(`${t.base}/api/camera`, { method: "POST", headers: { ...me, "content-type": "application/octet-stream" }, body: Buffer.from("chunk") });
    assert.equal((await upload()).status, 403, "no camera data accepted before consent");
    assert.equal((await fetch(`${t.base}/api/screens/1/take`, { method: "POST", headers: me, body: "{}" })).status, 403);

    const say = (body) => fetch(`${t.base}/api/consent`, { method: "POST", headers: me, body: JSON.stringify(body) });
    assert.equal((await say({ camera: true, screen: true, version: "2020-01-01" })).status, 400, "consent to another policy version is refused");
    assert.equal((await say({ camera: true, screen: true, version: POLICY_VERSION })).status, 200);
    assert.equal((await upload()).status, 200);
    assert.equal((await say({ camera: false, screen: false, version: POLICY_VERSION })).status, 200);
    assert.equal((await upload()).status, 403, "withdrawal stops acceptance at once");

    const proof = await t.db.many("SELECT type, detail, at FROM events WHERE username = 'sheroz' AND type LIKE 'consent.%' ORDER BY id");
    assert.deepEqual(proof.map((p) => p.type), ["consent.given", "consent.withdrawn"]);
    assert.deepEqual(JSON.parse(proof[0].detail), { policy: POLICY_VERSION, camera: true, screen: true, reason: "choice" });
    assert.ok(proof[0].at > 0);
  } finally {
    t.app.close();
  }
});

test("rights: a person downloads their own data (no password hash); others are refused; a supervisor can export for a request", async () => {
  const t = await start();
  try {
    const sheroz = await t.login("sheroz", "+15145550100");
    const abdullah = await t.login("abdullah", "+15145550101");
    const admin = await t.login("takatak", "+15145550102");
    await fetch(`${t.base}/api/notes`, { method: "POST", headers: sheroz, body: JSON.stringify({ text: "ma note" }) });
    await fetch(`${t.base}/api/privacy/requests`, { method: "POST", headers: sheroz, body: JSON.stringify({ kind: "access", detail: "Mes données svp" }) });
    assert.equal((await fetch(`${t.base}/api/privacy/requests`, { method: "POST", headers: sheroz, body: JSON.stringify({ kind: "access", detail: "   " }) })).status, 400);

    const mine = await fetch(`${t.base}/api/privacy/export`, { headers: sheroz });
    assert.equal(mine.status, 200);
    assert.match(mine.headers.get("content-disposition"), /attachment/);
    const text = await mine.text();
    const data = JSON.parse(text);
    assert.equal(data.account.username, "sheroz");
    assert.equal(data.account.phone, "+15145550100");
    assert.equal(data.notes[0].text, "ma note");
    assert.equal(data.privacyRequests.length, 1);
    assert.ok(data.sessions.length >= 1);
    assert.doesNotMatch(text, /scrypt|pass_hash|id_hash|session_hash|abdullah/);

    assert.equal((await fetch(`${t.base}/api/privacy/export?username=sheroz`, { headers: abdullah })).status, 403);
    assert.equal((await fetch(`${t.base}/api/privacy/export`)).status, 401);
    const forRequest = await fetch(`${t.base}/api/privacy/export?username=sheroz`, { headers: admin });
    assert.equal((await forRequest.json()).account.username, "sheroz");
    const logged = await t.db.many("SELECT username, detail FROM events WHERE type = 'privacy.export' ORDER BY id");
    assert.deepEqual(logged.map((e) => `${e.username}>${e.detail}`), ["sheroz>sheroz", "takatak>sheroz"]);

    assert.equal((await fetch(`${t.base}/privacy-requests`, { headers: abdullah })).status, 403);
    assert.equal((await fetch(`${t.base}/privacy-requests`, { headers: admin })).status, 200);
  } finally {
    t.app.close();
  }
});

test("screen recorder lease check (the script inside the screen image) accepts only a live lease for this screen and this boot", async () => {
  const ctx = await setup();
  const dir = join(ctx.config.recordingsDir, "control");
  const check = (screen) => {
    try {
      return execFileSync(process.execPath, [LEASE_CHECK, String(screen), dir], { encoding: "utf8" });
    } catch {
      return null;
    }
  };
  assert.equal(check(1), null, "no boot identity, no lease: no recording");
  const bootNonce = newBootIdentity(ctx.config.recordingsDir, 1);
  assert.equal(check(1), null, "boot identity alone is not permission");
  const generation = "a".repeat(64);
  publishLease(ctx.config.recordingsDir, { screen: 1, bootNonce, generation, now: Date.now(), authorized: true });
  assert.equal(check(1), generation);
  assert.equal(check(2), null, "a lease never covers another screen");
  newBootIdentity(ctx.config.recordingsDir, 1);
  assert.equal(check(1), null, "a lease from before a container restart is refused");
  const fresh = readFileSync(join(dir, "screen-1.boot"), "utf8");
  publishLease(ctx.config.recordingsDir, { screen: 1, bootNonce: fresh, generation, now: Date.now() - 4990, authorized: true });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(check(1), null, "an expired lease is refused");
  publishLease(ctx.config.recordingsDir, { screen: 1, bootNonce: fresh, generation, now: Date.now(), authorized: true });
  revokeLease(ctx.config.recordingsDir, 1);
  assert.equal(check(1), null, "a revoked lease is refused");
});

test("screen recording lease follows consent end to end: issued while held with consent, gone the moment consent is withdrawn", async () => {
  const t = await start();
  try {
    const me = await t.login("sheroz", "+15145550100");
    const dir = join(t.config.recordingsDir, "control");
    const check = () => {
      try {
        return execFileSync(process.execPath, [LEASE_CHECK, "1", dir], { encoding: "utf8" });
      } catch {
        return null;
      }
    };
    newBootIdentity(t.config.recordingsDir, 1);
    const post = (path, body = {}, headers = me) => fetch(t.base + path, { method: "POST", headers, body: JSON.stringify(body) });
    await t.app.refreshLeases();
    assert.equal(check(), null, "nobody holds the screen");
    await post("/api/consent", { camera: true, screen: true, version: POLICY_VERSION });
    await fetch(`${t.base}/api/camera`, { method: "POST", headers: { ...me, "content-type": "application/octet-stream" }, body: Buffer.from("chunk") });
    assert.equal((await post("/api/screens/1/take")).status, 200);
    await t.app.refreshLeases();
    assert.match(check() ?? "", /^[a-f0-9]{64}$/, "held with consent: the recorder may run");
    assert.equal((await post("/api/consent", { camera: false, screen: false, version: POLICY_VERSION })).status, 200);
    assert.equal(check(), null, "withdrawal removes the lease immediately");
    await t.app.refreshLeases();
    assert.equal(check(), null, "and the next refresh does not bring it back");
    assert.equal(await refreshRecordingLease(t.db, t.config, 1), null);
  } finally {
    t.app.close();
  }
});

test("deletion request: erase removes the account, its notes, sessions, consent and recordings; the journal keeps no name; others are untouched", async () => {
  const { eraseAccount } = await import("../lib/erasure.mjs");
  const { existsSync, mkdirSync, writeFileSync } = await import("node:fs");
  const t = await start();
  try {
    const sheroz = await t.login("sheroz", "+15145550100");
    const abdullah = await t.login("abdullah", "+15145550101");
    const post = (path, body, headers) => fetch(t.base + path, { method: "POST", headers, body: JSON.stringify(body) });
    for (const who of [sheroz, abdullah]) {
      await post("/api/consent", { camera: true, screen: true, version: POLICY_VERSION }, who);
      await fetch(`${t.base}/api/camera`, { method: "POST", headers: { ...who, "content-type": "application/octet-stream" }, body: Buffer.from("video") });
      await post("/api/notes", { text: "note" }, who);
    }
    assert.equal((await post("/api/screens/1/take", {}, sheroz)).status, 200);
    const request = await (await post("/api/privacy/requests", { kind: "deletion", detail: "Supprimez tout, mon cell est le 514 555 0100" }, sheroz)).json();
    // Screen recordings as the recorder names them.
    const day = join(t.config.recordingsDir, "screens", "s01", "2026-12-10");
    mkdirSync(day, { recursive: true });
    writeFileSync(join(day, "10-00-00_sheroz.mp4"), "x");
    writeFileSync(join(day, "11-00-00_abdullah.mp4"), "y");

    await assert.rejects(eraseAccount(t.db, t.config, "nobody"), /Unknown account/);
    const result = await eraseAccount(t.db, t.config, "sheroz", { requestId: request.id });
    assert.equal(result.notes, 1);
    assert.equal(result.recordingFilesDeleted, 2, "one camera file and one screen file");
    assert.deepEqual(result.driveArchive, { webcamFolder: "webcam/sheroz", screenFilePattern: "screens/**/*_sheroz.mp4" });

    const everything = JSON.stringify({
      users: await t.db.many("SELECT * FROM users"),
      sessions: await t.db.many("SELECT * FROM sessions"),
      notes: await t.db.many("SELECT * FROM notes"),
      consent: await t.db.many("SELECT * FROM recording_consent"),
      camera: await t.db.many("SELECT * FROM camera"),
      events: await t.db.many("SELECT * FROM events"),
      requests: await t.db.many("SELECT * FROM privacy_requests"),
      locks: await t.db.many("SELECT * FROM locks"),
    });
    assert.doesNotMatch(everything, /sheroz|5145550100|514 555 0100/, "no trace of the name, phone or request text in the database");
    assert.equal(existsSync(join(t.config.recordingsDir, "webcam", "sheroz")), false);
    assert.equal(existsSync(join(day, "10-00-00_sheroz.mp4")), false);
    assert.equal(existsSync(join(day, "11-00-00_abdullah.mp4")), true, "another person's recording stays");
    assert.equal(existsSync(join(t.config.recordingsDir, "webcam", "abdullah")), true);

    const kept = await t.db.one("SELECT username, status, review_note FROM privacy_requests WHERE id = $1", [request.id]);
    assert.match(kept.username, /^supprime-[a-f0-9]{10}$/);
    assert.equal(kept.status, "resolved", "the handled request stays as proof, without the name");
    assert.equal((await t.db.one("SELECT count(*)::int AS n FROM events WHERE type = 'privacy.account_erased'")).n, 1);
    assert.equal((await fetch(`${t.base}/api/me`, { headers: sheroz })).status, 401, "the erased person is signed out");
    assert.equal((await fetch(`${t.base}/api/me`, { headers: abdullah })).status, 200);
    assert.equal((await t.db.one("SELECT count(*)::int AS n FROM notes WHERE username = 'abdullah'")).n, 1);
    const screen1 = await t.db.one("SELECT username FROM locks WHERE screen = 1");
    assert.equal(screen1.username, null, "the screen the erased person held is free");
    await assert.rejects(eraseAccount(t.db, t.config, "sheroz"), /holds no data/);
  } finally {
    t.app.close();
  }
});

test("search engines: every page and API answers noindex, except the public privacy policy", async () => {
  const t = await start();
  try {
    for (const path of ["/login", "/setup", "/", "/healthz", "/api/me", "/privacy-requests", "/assets/app.js", "/nothing-here"]) {
      const response = await fetch(t.base + path, { redirect: "manual" });
      assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/, `${path} (HTTP ${response.status})`);
    }
    const policy = await fetch(`${t.base}/privacy`);
    assert.equal(policy.headers.get("x-robots-tag"), "index, nofollow");
  } finally {
    t.app.close();
  }
});

test("policy version: the browser code, the server and the published page all carry the same version", async () => {
  const appJs = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  assert.equal(/const POLICY_VERSION = "([^"]+)"/.exec(appJs)?.[1], POLICY_VERSION);
  const t = await start();
  try {
    assert.match(await (await fetch(`${t.base}/privacy`)).text(), new RegExp(`Version ${POLICY_VERSION}`));
    const me = await t.login("sheroz", "+15145550100");
    assert.equal((await (await fetch(`${t.base}/api/consent`, { headers: me })).json()).version, POLICY_VERSION);
  } finally {
    t.app.close();
  }
});
