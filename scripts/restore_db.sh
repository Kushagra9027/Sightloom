#!/usr/bin/env sh
# Sightloom PostgreSQL Verified Restore Script
set -eu

if [ "$#" -lt 1 ]; then
    echo "Usage: $0 <path-to-backup.dump>" >&2
    exit 1
fi

BACKUP_FILE="$1"
if [ ! -f "${BACKUP_FILE}" ]; then
    echo "Backup file not found: ${BACKUP_FILE}" >&2
    exit 1
fi

echo "[restore] Verifying backup archive header..."
docker compose exec -T postgres pg_restore --list < "${BACKUP_FILE}" >/dev/null

echo "[restore] Restoring ${BACKUP_FILE} into PostgreSQL..."
docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --no-privileges' < "${BACKUP_FILE}"

echo "[restore] Verifying users table..."
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT COUNT(*) AS users_restored FROM users;"'
echo "[restore] Restore verified."
