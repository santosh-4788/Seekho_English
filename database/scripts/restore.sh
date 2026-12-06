#!/usr/bin/env bash
# Restore the SQLite database from a backup (Linux). Stops the systemd service, keeps the previous
# database as *.before-restore-<timestamp>, copies the backup in, restarts and checks /health.
# Usage: sudo restore.sh /var/backups/english-learning/englishlearning-20261205-020000.db \
#                        /opt/english-learning/api/App_Data/englishlearning.db [service] [health-url]
set -euo pipefail
BACKUP="$1"; DB="$2"; SERVICE="${3:-english-learning-api}"; HEALTH="${4:-http://localhost:5080/health}"
[ -f "$BACKUP" ] || { echo "Backup not found: $BACKUP" >&2; exit 1; }
systemctl stop "$SERVICE"
STAMP=$(date +%Y%m%d-%H%M%S)
for s in "" "-wal" "-shm"; do [ -f "$DB$s" ] && mv "$DB$s" "$DB$s.before-restore-$STAMP"; done
cp "$BACKUP" "$DB"
chown --reference="$(dirname "$DB")" "$DB"
systemctl start "$SERVICE"
sleep 3
curl -fsS "$HEALTH" && echo " restored"
