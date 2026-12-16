#!/usr/bin/env node
// TAKATAK Control Room — owner commands, run inside the app container
// (Coolify › control-room › Terminal). Nothing here is ever committed.
//
//   node bin/admin.mjs prepare <takatak|sheroz|abdullah> <email> <+phone>
//       Sets the account's email and phone and prints a one-time link
//       (valid 48 h) where that person chooses their own password.
//   node bin/admin.mjs status
//       Shows the 3 accounts (masked) and the screens.
//   node bin/admin.mjs logout-all
//       Ends every session and frees every screen.
//   node bin/admin.mjs import-sqlite <path/to/control-room.sqlite3>
//       One-time copy of a former SQLite store into PostgreSQL (refused if
//       PostgreSQL already holds data).
//
//   node bin/admin.mjs erase <account> --confirm <account> [--request <id>]
//       After an ACCEPTED deletion request (Law 25): deletes that person's
//       account, sessions, notes, consent rows and recordings on the server,
//       and removes the name from the journal. Cannot be undone. Prints what
//       is left to delete in the Google Drive archive.
//
// The store is PostgreSQL (DATABASE_URL), self-hosted on Coolify.

import { prepareAccount } from "../lib/auth.mjs";
import { loadConfig, USERNAMES } from "../lib/config.mjs";
import { logEvent, openDb } from "../lib/db.mjs";
import { eraseAccount, eraseLeftoverFiles } from "../lib/erasure.mjs";
import { importSqlite } from "../lib/import-sqlite.mjs";
import { maskPhone } from "../lib/sms.mjs";

const { config } = loadConfig();
const [command, ...args] = process.argv.slice(2);
const USAGE = "Usage: node bin/admin.mjs prepare <takatak|sheroz|abdullah> <email> <+phone> | status | logout-all | import-sqlite <file> | erase <account> --confirm <account> [--request <id>]";

function maskEmail(email) {
  const [user, domain] = String(email ?? "").split("@");
  return user && domain ? `${user.slice(0, 2)}•••@${domain}` : "—";
}

if (!["prepare", "status", "logout-all", "import-sqlite", "erase"].includes(command)) {
  console.log(USAGE);
  process.exit(command ? 1 : 0);
}
if (!config.databaseUrl) {
  console.error("DATABASE_URL is required (PostgreSQL).");
  process.exit(1);
}

const db = await openDb(config.databaseUrl, { max: 1 });
try {
  if (command === "prepare") {
    const [username, email, phone] = args;
    const token = await prepareAccount(db, { username, email, phone });
    const origin = config.publicOrigin || `http://localhost:${config.port}`;
    console.log(`Account ${username.toLowerCase()} ready. Send this link to that person only (valid 48 h, one use):`);
    console.log(`${origin}/setup?token=${token}`);
  } else if (command === "status") {
    for (const username of USERNAMES) {
      const user = await db.one("SELECT email, phone, pass_hash, locked_until FROM users WHERE username = $1", [username]);
      const stateText = !user ? "not prepared" : !user.pass_hash ? "waiting for password" : user.locked_until > Date.now() ? "locked 15 min" : "active";
      console.log(`${username.padEnd(9)} ${stateText.padEnd(22)} ${maskEmail(user?.email)} ${user ? maskPhone(user.phone) : ""}`);
    }
    for (const lock of await db.many("SELECT screen, username, admin_locked FROM locks ORDER BY screen")) {
      console.log(`screen ${lock.screen}: ${lock.admin_locked ? "blocked" : lock.username ?? "free"}`);
    }
  } else if (command === "logout-all") {
    await db.tx(async (c) => {
      await c.exec("DELETE FROM sessions; DELETE FROM pending_logins; UPDATE locks SET username = NULL, session_hash = NULL, acquired_at = NULL, heartbeat_at = NULL;");
      await logEvent(c, { username: "admin-cli", type: "admin.logout_all" });
    });
    console.log("All sessions ended; markers are removed on the next sweep (15 s).");
  } else if (command === "erase") {
    const [account, ...flags] = args;
    const flag = (name) => (flags.includes(name) ? flags[flags.indexOf(name) + 1] : undefined);
    if (!account || flag("--confirm") !== account) {
      throw new Error("Nothing erased. Repeat the account to confirm: node bin/admin.mjs erase <account> --confirm <account>");
    }
    const request = flag("--request");
    if (request !== undefined && !/^\d+$/.test(request)) throw new Error("--request takes the request number.");
    const remote = process.env.ARCHIVE_REMOTE || "gdrive:TAKATAK-Salle-de-controle";
    try {
      const result = await eraseAccount(db, config, account, { requestId: request === undefined ? null : Number(request) });
      console.log("Erased on this server:", result);
      console.log("Still to delete in the Google Drive archive (run in the archiver container):");
      console.log(`  rclone purge "${remote}/${result.driveArchive.webcamFolder}"`);
      console.log(`  rclone delete "${remote}" --include "${result.driveArchive.screenFilePattern}" --drive-use-trash=false`);
    } catch (error) {
      if (!/holds no data/.test(error.message)) throw error;
      const leftovers = eraseLeftoverFiles(config, account);
      console.log(`${error.message} Leftover recording files removed: ${leftovers}.`);
    }
  } else if (command === "import-sqlite") {
    const counts = await importSqlite(db, args[0] ?? "/data/control-room.sqlite3");
    console.log("Imported into PostgreSQL:", counts);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
