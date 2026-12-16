// PostgreSQL behaviour of the Control Room store — run against a real server.
// Signed: Taktak — 2026-12-05
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { completeSetup, finishLogin, prepareAccount, startLogin } from "../lib/auth.mjs";
import { appendCameraChunk } from "../lib/camera.mjs";
import { loadConfig } from "../lib/config.mjs";
import { migrate, openDb, SCHEMA_VERSION } from "../lib/db.mjs";
import { importSqlite } from "../lib/import-sqlite.mjs";
import { createPool, parseDatabaseUrl } from "../lib/pg.mjs";
import { ensureScreens, takeScreen } from "../lib/screens.mjs";
import { createServer } from "../server.mjs";
import { setup, TEST_DATABASE_URL } from "./helpers.mjs";

const PASSWORD = "a-long-family-password";

test("configuration: PostgreSQL only — DATABASE_URL required, MongoDB and SQLite refused", () => {
  assert.ok(loadConfig({ SMS_MODE: "console" }).problems.some((p) => /DATABASE_URL is required/.test(p)));
  for (const url of ["mongodb://db:27017/control", "mongodb+srv://x/y", "sqlite:///data/control.sqlite3", "/data/control-room.sqlite3"]) {
    assert.ok(loadConfig({ SMS_MODE: "console", DATABASE_URL: url }).problems.some((p) => /PostgreSQL URL/.test(p)), url);
  }
  assert.deepEqual(loadConfig({ SMS_MODE: "console", DATABASE_URL: "postgres://a:b@control-db:5432/control_room" }).problems, []);
  assert.throws(() => parseDatabaseUrl("mongodb://db/x"), /PostgreSQL only/);
  const parsed = parseDatabaseUrl("postgresql://control:p%40ss@control-db:6543/control_room?sslmode=require");
  assert.equal(parsed.password, "p@ss");
  assert.equal(parsed.port, 6543);
  assert.equal(parsed.sslmode, "require");
});

test("client: SCRAM login, typed values, errors leave the pool usable, rollback", async () => {
  const pool = createPool(TEST_DATABASE_URL, { max: 2 });
  try {
    const row = await pool.one("SELECT 1::int AS a, $1::bigint AS b, $2::text AS c, NULL AS d, true AS e", [1_796_530_095_382, "é ' \" \\ x"]);
    assert.deepEqual(row, { a: 1, b: 1_796_530_095_382, c: "é ' \" \\ x", d: null, e: true });
    await assert.rejects(pool.query("SELECT * FROM table_that_does_not_exist"), (e) => e.code === "42P01");
    assert.equal((await pool.one("SELECT 2 AS ok")).ok, 2, "connection still usable after an error");
    await assert.rejects(pool.one("SELECT 9223372036854775807::bigint AS big"), /safe integer/);
    await pool.exec("CREATE TEMP TABLE IF NOT EXISTS tx_probe (id int)");
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => pool.one("SELECT $1::int * 2 AS v", [i])));
    assert.deepEqual(results.map((r) => r.v), Array.from({ length: 12 }, (_, i) => i * 2));
  } finally {
    await pool.end();
  }
  const wrong = new URL(TEST_DATABASE_URL);
  wrong.password = "definitely-not-the-password";
  const bad = createPool(wrong.toString(), { max: 1 });
  await assert.rejects(bad.one("SELECT 1"), (e) => e.code === "28P01");
  await bad.end();
});

test("migrations: versioned, idempotent, safe when two app containers start together", async () => {
  const ctx = await setup();
  await Promise.all([migrate(ctx.db), migrate(ctx.db), migrate(ctx.db)]);
  const versions = await ctx.db.many("SELECT version FROM schema_migrations ORDER BY version");
  assert.deepEqual(versions.map((v) => v.version), Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1));
  const columns = await ctx.db.many(
    "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'sessions' ORDER BY ordinal_position",
  );
  assert.equal(columns.find((c) => c.column_name === "expires_at").data_type, "bigint", "epoch milliseconds fit");
});

test("concurrency: two people grabbing one screen at the same instant — exactly one wins", async () => {
  const ctx = await setup();
  await ensureScreens(ctx.db, ctx.config.screenCount);
  const t = 2_000_000;
  const people = Array.from({ length: 8 }, (_, i) => ({ username: i % 2 ? "sheroz" : "abdullah", idHash: String(i).repeat(64).slice(0, 64) }));
  for (const who of people) await appendCameraChunk(ctx.db, ctx.config.recordingsDir, who, Buffer.from("x"), t);
  const results = await Promise.all(people.map((who) => takeScreen(ctx.db, ctx.config, who, 1, t)));
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, people.length - 1);
  const taken = await ctx.db.many("SELECT type FROM events WHERE type = 'screen.taken'");
  assert.equal(taken.length, 1);
});

test("concurrency: one SMS code opens one session even if sent 6 times at once; parallel wrong passwords all count", async () => {
  const ctx = await setup();
  const token = await prepareAccount(ctx.db, { username: "sheroz", email: "s@example.test", phone: "+15145550100" });
  assert.equal((await completeSetup(ctx.db, { token, password: PASSWORD })).ok, true);
  const step1 = await startLogin(ctx.db, ctx.sms, { username: "sheroz", password: PASSWORD });
  const code = ctx.codes.at(-1);
  const results = await Promise.all(
    Array.from({ length: 6 }, () => finishLogin(ctx.db, ctx.sms, { pendingId: step1.pendingId, code, sessionHours: 12 })),
  );
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal((await ctx.db.one("SELECT count(*)::int AS n FROM sessions")).n, 1);

  const t0 = 5_000_000;
  await Promise.all(Array.from({ length: 5 }, () => startLogin(ctx.db, ctx.sms, { username: "sheroz", password: "wrong-password-123", now: t0 })));
  const locked = await startLogin(ctx.db, ctx.sms, { username: "sheroz", password: PASSWORD, now: t0 + 1000 });
  assert.equal(locked.status, 429, "5 simultaneous wrong guesses lock the account");
});

test("one-time import of a former SQLite store; a second import is refused", async () => {
  const ctx = await setup();
  const file = join(ctx.dir, "control-room.sqlite3");
  const old = new DatabaseSync(file);
  old.exec(readFileSync(new URL("./fixtures/sqlite-schema-2026-11.sql", import.meta.url), "utf8"));
  old.prepare("INSERT INTO users (username, email, phone, pass_hash, failed, locked_until, created_at) VALUES ('takatak', 't@example.test', '+15145550101', 'scrypt$x', 0, 0, ?)").run(1_700_000_000_000);
  old.prepare("INSERT INTO locks (screen, admin_locked) VALUES (1, 1)").run();
  for (let i = 0; i < 3; i += 1) old.prepare("INSERT INTO events (at, username, type) VALUES (?, 'takatak', 'login.success')").run(1_700_000_000_000 + i);
  old.prepare("INSERT INTO notes (at, username, screen, text) VALUES (?, 'takatak', 1, 'note é')").run(1_700_000_000_500);
  old.close();

  const counts = await importSqlite(ctx.db, file);
  assert.equal(counts.users, 1);
  assert.equal(counts.events, 3);
  assert.equal((await ctx.db.one("SELECT text FROM notes")).text, "note é");
  assert.equal((await ctx.db.one("SELECT admin_locked FROM locks WHERE screen = 1")).admin_locked, 1);
  await ctx.db.query("INSERT INTO events (at, type) VALUES (1, 'after.import')");
  const ids = (await ctx.db.many("SELECT id FROM events ORDER BY id")).map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "sequence continues after imported ids");
  await assert.rejects(importSqlite(ctx.db, file), /import refused/);
});

test("health check answers only when PostgreSQL answers", async () => {
  const ctx = await setup();
  const app = await createServer({ config: ctx.config, db: ctx.db, sms: ctx.sms });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  try {
    const ok = await fetch(`http://127.0.0.1:${app.address().port}/healthz`);
    assert.equal(ok.status, 200);
  } finally {
    app.close();
  }
  const broken = { ...ctx.db, one: async () => { throw new Error("connection refused"); } };
  const app2 = await createServer({ config: ctx.config, db: { ...broken, query: ctx.db.query }, sms: ctx.sms });
  await new Promise((resolve) => app2.listen(0, "127.0.0.1", resolve));
  try {
    const down = await fetch(`http://127.0.0.1:${app2.address().port}/healthz`);
    assert.equal(down.status, 500);
  } finally {
    app2.close();
  }
});

test("openDb refuses to start without DATABASE_URL", async () => {
  await assert.rejects(openDb(""), /DATABASE_URL is required/);
});

// ---------------------------------------------------------------- Law 25 (Taktak, 2026-12-09)
test("Law 25 configuration: production refuses to start without the privacy officer's contact and the archive retention", () => {
  const base = { NODE_ENV: "production", SMS_MODE: "twilio", TWILIO_ACCOUNT_SID: "AC", TWILIO_AUTH_TOKEN: "t", TWILIO_VERIFY_SERVICE_SID: "VA", DATABASE_URL: "postgres://a:b@db:5432/c", PUBLIC_ORIGIN: "https://x.example", SCREEN_PASSWORD: "x".repeat(20) };
  const missing = loadConfig(base).problems;
  assert.ok(missing.some((p) => /PRIVACY_OFFICER_CONTACT/.test(p)));
  assert.ok(missing.some((p) => /ARCHIVE_RETENTION_MONTHS/.test(p)));
  const ok = loadConfig({ ...base, PRIVACY_OFFICER_CONTACT: "privacy@example.test", ARCHIVE_RETENTION_MONTHS: "12" });
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.config.privacyOfficerName, "Pierre Lévesque");
});
