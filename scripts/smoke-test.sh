#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${APP_URL:-http://127.0.0.1}"
GRAFANA_URL=""
GRAFANA_HOST=""
CHECK_INTERNAL="false"

usage() {
  cat <<'EOF'
Usage: scripts/smoke-test.sh [--base-url <url>] [--grafana-url <url>] [--grafana-host <host>] [--internal]

Verify DevNotes edge routing, SPA, readiness probes, Prometheus metrics,
Swagger docs, Grafana health, and optional internal observability targets.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --base-url)
      BASE_URL="${2%/}"
      shift 2
      ;;
    --grafana-url)
      GRAFANA_URL="${2%/}"
      shift 2
      ;;
    --grafana-host)
      GRAFANA_HOST="$2"
      shift 2
      ;;
    --internal)
      CHECK_INTERNAL="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

echo "[1/6] Checking frontend SPA root (${BASE_URL}/)..."
ROOT_HTML="$(curl -fsS "${BASE_URL}/")"
echo "$ROOT_HTML" | grep -q "DevNotes"

echo "[2/6] Checking API liveness (${BASE_URL}/api/health/live)..."
curl -fsS "${BASE_URL}/api/health/live" | grep -q '"status":"ok"'

echo "[3/6] Checking API readiness (${BASE_URL}/api/health/ready)..."
READY_JSON="$(curl -fsS "${BASE_URL}/api/health/ready")"
echo "$READY_JSON" | grep -q '"db":"connected"'
echo "$READY_JSON" | grep -q '"uploadsWritable":true'

echo "[4/6] Checking Prometheus metrics (${BASE_URL}/metrics)..."
curl -fsS "${BASE_URL}/metrics" | grep -q "devnotes_http_requests_total"

echo "[5/6] Checking Swagger docs (${BASE_URL}/api/docs)..."
DOCS_CODE="$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/api/docs")"
if [[ "$DOCS_CODE" != "200" && "$DOCS_CODE" != "301" ]]; then
  echo "Unexpected Swagger HTTP status: ${DOCS_CODE}" >&2
  exit 1
fi

echo "[6/6] Checking Grafana health..."
if [[ -n "$GRAFANA_URL" ]]; then
  curl -fsS "${GRAFANA_URL}/api/health" | grep -q '"database": "ok"'
elif [[ -n "$GRAFANA_HOST" ]]; then
  curl -fsS -H "Host: ${GRAFANA_HOST}" "${BASE_URL}/api/health" | grep -q '"database": "ok"'
else
  docker compose exec -T grafana wget -qO- http://127.0.0.1:3000/api/health | grep -q '"database": "ok"'
fi

if [[ "$CHECK_INTERNAL" == "true" ]]; then
  echo "[internal] Checking Prometheus targets & Loki readiness..."
  TARGETS_JSON="$(docker compose exec -T prometheus wget -qO- http://127.0.0.1:9090/api/v1/targets)"
  for job in prometheus node cadvisor postgres nginx devnotes-api; do
    echo "$TARGETS_JSON" | grep -q "\"job\":\"${job}\"" || {
      echo "Missing Prometheus job: ${job}" >&2
      exit 1
    }
  done
  LOKI_READY="false"
  for _ in $(seq 1 15); do
    if docker compose exec -T grafana wget -qO- http://loki:3100/ready 2>/dev/null | grep -q "ready"; then
      LOKI_READY="true"
      break
    fi
    sleep 2
  done
  if [[ "$LOKI_READY" != "true" ]]; then
    echo "Loki did not become ready within timeout" >&2
    exit 1
  fi
fi

echo "All smoke checks passed."
