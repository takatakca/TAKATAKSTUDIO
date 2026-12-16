// Pure validation primitive; not wired to FFmpeg or marker publication.
export const LEASE_MAX_MS = 5000;
export function validRecordingLease(lease, {screen, bootNonce, now}) {
  return Boolean(lease && lease.version === 1 &&
    Number.isInteger(screen) && screen > 0 && lease.screen === screen &&
    typeof bootNonce === "string" && /^[a-f0-9]{64}$/.test(bootNonce) &&
    lease.bootNonce === bootNonce &&
    typeof lease.generation === "string" && /^[a-f0-9]{64}$/.test(lease.generation) &&
    Number.isSafeInteger(now) && Number.isSafeInteger(lease.issuedAt) &&
    Number.isSafeInteger(lease.expiresAt) &&
    lease.issuedAt <= now && now < lease.expiresAt &&
    lease.expiresAt - lease.issuedAt <= LEASE_MAX_MS);
}
