#!/usr/bin/env sh
# Sightloom Uptime & Readiness Verification Script
set -eu

BASE_URL="${1:-http://localhost:5173}"

echo "[uptime] Checking frontend health -> ${BASE_URL}/health"
curl -fsS --max-time 10 "${BASE_URL}/health" >/dev/null

echo "[uptime] Checking backend readiness via proxy -> ${BASE_URL}/api/health/ready"
READY_JSON="$(curl -fsS --max-time 10 "${BASE_URL}/api/health/ready")"
echo "${READY_JSON}"

echo "${READY_JSON}" | grep -q '"database":"connected"'
echo "[uptime] OK — all health checks passed."
