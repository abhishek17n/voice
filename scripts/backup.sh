#!/usr/bin/env bash
# Backs up the Letterly Postgres database and the recordings directory
# (mp3s + transcripts live in different places: transcripts are DB rows,
# audio is on disk under data/recordings — this backs up both).
#
# Usage: ./scripts/backup.sh [backup-dir]
#   backup-dir defaults to ./backups (gitignored, sits next to data/)
#
# Keeps the most recent KEEP backups and prunes older ones automatically,
# so this is safe to run on a schedule (e.g. cron) without slowly filling
# the disk back up.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_ROOT="${1:-$REPO_ROOT/backups}"
KEEP="${KEEP:-7}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$BACKUP_ROOT/$TIMESTAMP"

cd "$REPO_ROOT"

if ! docker compose ps --status running --services | grep -qx postgres; then
  echo "postgres container is not running (try: docker compose up -d postgres) — aborting" >&2
  exit 1
fi

mkdir -p "$DEST"

echo "==> Dumping database to $DEST/letterly-db.sql"
docker compose exec -T postgres pg_dump -U postgres letterly > "$DEST/letterly-db.sql"

echo "==> Archiving recordings to $DEST/letterly-recordings.tar.gz"
tar czf "$DEST/letterly-recordings.tar.gz" \
  -C "$REPO_ROOT/data" \
  --exclude="recordings/.chunks" \
  --exclude="recordings/.live" \
  --exclude="recordings/*.tmp" \
  recordings

echo "==> Backup complete:"
du -sh "$DEST"/*

KEPT_DIRS=$(ls -1dt "$BACKUP_ROOT"/*/ 2>/dev/null | head -n "$KEEP")
ALL_DIRS=$(ls -1dt "$BACKUP_ROOT"/*/ 2>/dev/null)
STALE_DIRS=$(comm -23 <(echo "$ALL_DIRS" | sort) <(echo "$KEPT_DIRS" | sort))

if [ -n "$STALE_DIRS" ]; then
  echo "==> Pruning old backups (keeping most recent $KEEP):"
  echo "$STALE_DIRS" | while read -r old; do
    [ -n "$old" ] || continue
    echo "  removing $old"
    rm -rf "$old"
  done
fi
