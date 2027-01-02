#!/usr/bin/env sh
# Sightloom PostgreSQL Backup Script (verified with pg_dump + pg_restore --list)
set -eu

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${BACKUP_DIR}"
DB_DUMP_FILE="${BACKUP_DIR}/sightloom_db_${TIMESTAMP}.dump"

echo "[backup] Creating PostgreSQL custom-format dump -> ${DB_DUMP_FILE}"
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "${DB_DUMP_FILE}"

echo "[backup] Verifying dump integrity via pg_restore --list"
docker compose exec -T postgres pg_restore --list < "${DB_DUMP_FILE}" >/dev/null

echo "[backup] Completed successfully: ${DB_DUMP_FILE}"
