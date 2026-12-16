// TAKATAK Control Room — configuration from the environment.
// Secrets (Twilio, screen password) only come from the environment, never
// from source. See ../.env.example for every variable.

export const USERNAMES = ["sheroz", "abdullah", "takatak"];

function int(value, fallback) {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  const smsMode = (env.SMS_MODE ?? "twilio").trim();
  const config = {
    production,
    port: int(env.PORT, 8080),
    // PostgreSQL only (self-hosted on Coolify). Example: postgres://control:***@control-db:5432/control_room
    databaseUrl: (env.DATABASE_URL ?? "").trim(),
    recordingsDir: env.RECORDINGS_DIR ?? "./recordings",
    screenCount: Math.min(int(env.SCREEN_COUNT, 6), 12),
    screenUrlTemplate: env.SCREEN_URL_TEMPLATE ?? "http://screen-{n}:3000",
    screenUser: env.SCREEN_USER ?? "abc",
    screenPassword: env.SCREEN_PASSWORD ?? "",
    supervisors: (env.SUPERVISORS ?? "takatak").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    cameraRequired: env.CAMERA_REQUIRED !== "false",
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : production,
    publicOrigin: (env.PUBLIC_ORIGIN ?? "").replace(/\/$/, ""),
    sessionHours: int(env.SESSION_HOURS, 12),
    lockTimeoutSeconds: int(env.LOCK_TIMEOUT_SECONDS, 90),
    cameraTimeoutSeconds: int(env.CAMERA_TIMEOUT_SECONDS, 45),
    // Québec Law 25: the person in charge of personal information, shown in the policy.
    privacyOfficerName: (env.PRIVACY_OFFICER_NAME ?? "Pierre Lévesque").trim(),
    privacyOfficerContact: (env.PRIVACY_OFFICER_CONTACT ?? "").trim(),
    retentionDays: int(env.RETENTION_DAYS, 30),
    // How long archived recordings are kept in Google Drive before deletion (owner decision).
    archiveRetentionMonths: int(env.ARCHIVE_RETENTION_MONTHS, 0),
    smsMode,
    twilio: {
      accountSid: env.TWILIO_ACCOUNT_SID ?? "",
      authToken: env.TWILIO_AUTH_TOKEN ?? "",
      verifyServiceSid: env.TWILIO_VERIFY_SERVICE_SID ?? "",
    },
  };
  const problems = [];
  if (!config.databaseUrl) problems.push("DATABASE_URL is required (PostgreSQL, for example postgres://control:password@control-db:5432/control_room).");
  else if (!/^postgres(ql)?:\/\//.test(config.databaseUrl)) problems.push("DATABASE_URL must be a PostgreSQL URL (postgres://…). MongoDB and SQLite are not used.");
  if (smsMode !== "twilio" && smsMode !== "console") problems.push("SMS_MODE must be twilio or console.");
  if (production && smsMode === "console") problems.push("SMS_MODE=console is refused in production: every login needs a real SMS code.");
  if (smsMode === "twilio" && (!config.twilio.accountSid || !config.twilio.authToken || !config.twilio.verifyServiceSid)) {
    problems.push("TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID are required.");
  }
  if (production && !config.publicOrigin) problems.push("PUBLIC_ORIGIN is required in production (for example https://control.example.com).");
  if (production && config.screenPassword.length < 16) problems.push("SCREEN_PASSWORD must be at least 16 characters in production.");
  if (production && !config.privacyOfficerName) problems.push("PRIVACY_OFFICER_NAME is required in production (Law 25).");
  if (production && config.privacyOfficerContact.length < 6) {
    problems.push("PRIVACY_OFFICER_CONTACT is required in production (Law 25): the privacy officer's confirmed business email, phone or address, shown in the policy.");
  }
  if (production && !config.archiveRetentionMonths) {
    problems.push("ARCHIVE_RETENTION_MONTHS is required in production (Law 25): how many months archived recordings are kept before deletion, shown in the policy.");
  }
  return { config, problems };
}
