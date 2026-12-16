#!/bin/sh
# TAKATAK Control Room — recordings older than RETENTION_DAYS go to Google
# Drive, then leave the server. `rclone move` deletes a file only after its
# upload is verified. Without a configured Drive remote nothing is deleted.
# 2026-12-06 — Taktak: also copies the nightly PostgreSQL dumps off the server.
set -u
RETENTION_DAYS="${RETENTION_DAYS:-30}"
REMOTE="${ARCHIVE_REMOTE:-gdrive:TAKATAK-Salle-de-controle}"
INTERVAL="${ARCHIVE_INTERVAL_SECONDS:-86400}"
# 2026-12-11 — Taktak (Law 25): the policy promises that archives are destroyed
# after ARCHIVE_RETENTION_MONTHS. Unset or not a whole number >= 1: nothing is
# ever deleted from the archive.
ARCHIVE_MONTHS="${ARCHIVE_RETENTION_MONTHS:-}"

while true; do
  if rclone listremotes 2>/dev/null | grep -q "^${REMOTE%%:*}:$"; then
    echo "[archiver] $(date -u +%FT%TZ) moving recordings older than ${RETENTION_DAYS} days to ${REMOTE}"
    rclone move /recordings "$REMOTE" \
      --min-age "${RETENTION_DAYS}d" \
      --include "screens/**" --include "webcam/**" \
      --delete-empty-src-dirs --checksum --log-level INFO \
      || echo "[archiver] move failed; files stay on the server and are retried next run"
    # Nightly PostgreSQL dumps: copied (never moved) so the server keeps its own 14 days.
    if [ -d /db-backups ]; then
      rclone copy /db-backups "$REMOTE/db-backups" --include "control_room-*.sql.gz" --checksum --log-level INFO \
        || echo "[archiver] database backup copy failed; retried next run"
    fi
    case "$ARCHIVE_MONTHS" in
      ''|*[!0-9]*|0*) echo "[archiver] ARCHIVE_RETENTION_MONTHS not set: no archive is deleted" ;;
      *)
        echo "[archiver] deleting archives older than ${ARCHIVE_MONTHS} months from ${REMOTE}"
        # Permanent deletion (not the Drive trash): the retention period is over.
        rclone delete "$REMOTE" --min-age "${ARCHIVE_MONTHS}M" \
          --include "screens/**" --include "webcam/**" --include "db-backups/**" \
          --rmdirs --drive-use-trash=false --log-level INFO \
          || echo "[archiver] archive clean-up failed; retried next run"
        ;;
    esac
  else
    echo "[archiver] $(date -u +%FT%TZ) no Drive remote '${REMOTE%%:*}' configured: nothing archived or deleted"
  fi
  sleep "$INTERVAL"
done
