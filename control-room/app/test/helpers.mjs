import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";

import { loadConfig } from "../lib/config.mjs";
import { openDb } from "../lib/db.mjs";
import { createPool } from "../lib/pg.mjs";
import { createSms } from "../lib/sms.mjs";

// Tests run against a real PostgreSQL (never a fake): set TEST_DATABASE_URL,
// e.g. postgres://takatak:password@127.0.0.1:5432/control_room_test.
// Each setup() gets its own schema, dropped when the file's tests end.
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
if (!TEST_DATABASE_URL) {
  // Fail the file at once (blocked state, not a silent skip and not a hang).
  throw new Error("TEST_DATABASE_URL is required: the Control Room tests run against a real PostgreSQL server.");
}

const opened = [];
let admin = null;

function adminPool() {
  admin ??= createPool(TEST_DATABASE_URL, { max: 1 });
  return admin;
}

export async function freshDatabaseUrl() {
  const schema = `t_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  await adminPool().exec(`CREATE SCHEMA ${schema}`);
  const url = new URL(TEST_DATABASE_URL);
  url.searchParams.set("options", `-c search_path=${schema}`);
  return { url: url.toString(), schema };
}

export async function setup(env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "control-room-"));
  const { url, schema } = await freshDatabaseUrl();
  const { config } = loadConfig({
    SMS_MODE: "console",
    DATABASE_URL: url,
    RECORDINGS_DIR: join(dir, "recordings"),
    SCREEN_PASSWORD: "screen-password-for-tests",
    ...env,
  });
  const db = await openDb(url);
  opened.push({ db, schema });
  const codes = [];
  const sms = createSms(config, { log: (line) => codes.push(line.match(/(\d{6})$/)?.[1]) });
  return { dir, config, db, sms, codes, schema };
}

after(async () => {
  for (const { db, schema } of opened.splice(0)) {
    await db.end();
    await admin?.exec(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  }
  await admin?.end();
  admin = null;
});
