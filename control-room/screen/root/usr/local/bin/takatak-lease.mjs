#!/usr/bin/env node
// TAKATAK Control Room — recording lease check, run by the screen recorder.
// Prints the lease generation and exits 0 only when a valid, unexpired lease
// for THIS screen and THIS container boot exists. Anything else (no file,
// bad JSON, wrong screen, other boot, expired, too long) exits 1: no recording.
// Same rules as app/lib/recording-lease.mjs (tested together in the app tests).
// Signed: Taktak — 2026-12-09
import { readFileSync } from "node:fs";
import { join } from "node:path";

const LEASE_MAX_MS = 5000;
const screen = Number(process.argv[2]);
const dir = process.argv[3] ?? "/recordings/control";
try {
  if (!Number.isInteger(screen) || screen < 1) throw new Error("screen");
  const bootNonce = readFileSync(join(dir, `screen-${screen}.boot`), "utf8");
  const lease = JSON.parse(readFileSync(join(dir, `screen-${screen}.lease.json`), "utf8"));
  const now = Date.now();
  const hex = /^[a-f0-9]{64}$/;
  const ok =
    lease && lease.version === 1 && lease.screen === screen &&
    hex.test(bootNonce) && lease.bootNonce === bootNonce &&
    typeof lease.generation === "string" && hex.test(lease.generation) &&
    Number.isSafeInteger(lease.issuedAt) && Number.isSafeInteger(lease.expiresAt) &&
    lease.issuedAt <= now && now < lease.expiresAt &&
    lease.expiresAt - lease.issuedAt <= LEASE_MAX_MS;
  if (!ok) throw new Error("invalid");
  process.stdout.write(lease.generation);
} catch {
  process.exit(1);
}
