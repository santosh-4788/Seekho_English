#!/usr/bin/env bash
# Online backup of the SQLite database (Linux). Uses the API's "backup" command (SQLite VACUUM INTO),
# which is safe while the API is running. Keeps the newest $KEEP backups.
# Usage: backup.sh /opt/english-learning/api /var/backups/english-learning [keep]
set -euo pipefail
APP_DIR="$1"; BACKUP_DIR="$2"; KEEP="${3:-30}"
cd "$APP_DIR"
dotnet ./EnglishLearning.API.dll backup "$BACKUP_DIR"
ls -1t "$BACKUP_DIR"/englishlearning-*.db 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm --
