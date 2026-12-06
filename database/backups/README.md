# Backups

Backups are **never committed**. This folder only documents where they go.

Production backups are written on the backend server by `database/scripts/backup.ps1` (Windows) or
`database/scripts/backup.sh` (Linux) — for example to `D:\backups\english-learning` or
`/var/backups/english-learning` — and should also be copied to a second disk or machine.

See `deployment/documentation/backend-deployment.md` → *Backups* and *Restore*.
