// TAKATAK Control Room — privacy helpers (Québec Law 25).
// Policy version, consent proof and the access/portability export.
// Signed: Taktak — 2026-12-09

import { readFileSync } from "node:fs";

/** Version of the published policy. A consent given for another version is not valid. */
export const POLICY_VERSION = "2026-12-09";

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

/** Renders the policy page with the privacy officer taken from the configuration. */
export function renderPolicy(file, config) {
  const contact = config.privacyOfficerContact;
  return readFileSync(file, "utf8")
    .replaceAll("{{OFFICER_NAME}}", escapeHtml(config.privacyOfficerName))
    .replaceAll("{{OFFICER_CONTACT_FR}}", contact ? escapeHtml(contact) : "coordonnées à confirmer avant la mise en service")
    .replaceAll("{{OFFICER_CONTACT_EN}}", contact ? escapeHtml(contact) : "contact details to be confirmed before go-live")
    .replaceAll("{{RETENTION_DAYS}}", escapeHtml(config.retentionDays))
    .replaceAll("{{ARCHIVE_FR}}", config.archiveRetentionMonths ? `${config.archiveRetentionMonths} mois` : "une durée à confirmer avant la mise en service")
    .replaceAll("{{ARCHIVE_EN}}", config.archiveRetentionMonths ? `${config.archiveRetentionMonths} months` : "a period to be confirmed before go-live")
    .replaceAll("{{POLICY_VERSION}}", POLICY_VERSION);
}

/** Proof of each consent decision: who, when, what, which policy version. Append-only (events). */
export async function logConsent(c, { username, camera, screen, reason = "choice", now }) {
  await c.query("INSERT INTO events (at, username, type, detail) VALUES ($1, $2, $3, $4)", [
    now,
    username,
    camera || screen ? "consent.given" : "consent.withdrawn",
    JSON.stringify({ policy: POLICY_VERSION, camera, screen, reason }),
  ]);
}

/**
 * Everything the Control Room holds about one account, as plain data
 * (rights of access and portability). Password and token hashes are never included.
 */
export async function exportUserData(db, username, now = Date.now()) {
  const account = await db.one("SELECT username, email, phone, created_at FROM users WHERE username = $1", [username]);
  return {
    generatedAt: new Date(now).toISOString(),
    policyVersion: POLICY_VERSION,
    account: account ?? null,
    sessions: await db.many("SELECT created_at, expires_at, ip, user_agent FROM sessions WHERE username = $1 ORDER BY created_at", [username]),
    consent: await db.many("SELECT policy_version, camera, screen, updated_at FROM recording_consent WHERE username = $1 ORDER BY updated_at", [username]),
    journal: await db.many("SELECT at, screen, type, detail FROM events WHERE username = $1 ORDER BY id", [username]),
    notes: await db.many("SELECT at, screen, text FROM notes WHERE username = $1 ORDER BY id", [username]),
    cameraRecordings: await db.many("SELECT file, started_at, last_chunk_at, bytes FROM camera WHERE username = $1 ORDER BY started_at", [username]),
    privacyRequests: await db.many("SELECT id, kind, detail, created_at, status, reviewed_at, review_note FROM privacy_requests WHERE username = $1 ORDER BY id", [username]),
  };
}
