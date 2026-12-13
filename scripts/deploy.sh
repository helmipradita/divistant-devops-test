#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$PROJECT_DIR"

TARGET_TAG="${1:-latest}"

if [[ ! -f ".env" ]]; then
  echo "Error: /opt/devnotes/.env is missing." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

PREV_TAG="${IMAGE_TAG:-latest}"
APP_DOMAIN="${APP_DOMAIN:-divistant.helmipradita.dev}"
GRAFANA_DOMAIN="${GRAFANA_DOMAIN:-divistant-grafana.helmipradita.dev}"

set_env_tag() {
  local tag="$1"
  if grep -q '^IMAGE_TAG=' .env; then
    sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=${tag}/" .env
  else
    printf '\nIMAGE_TAG=%s\n' "$tag" >> .env
  fi
}

rollback() {
  echo "[rollback] Reverting IMAGE_TAG to ${PREV_TAG}..." >&2
  set_env_tag "$PREV_TAG"
  IMAGE_TAG="$PREV_TAG" docker compose pull frontend backend </dev/null >/dev/null 2>&1 || true
  IMAGE_TAG="$PREV_TAG" docker compose up -d --no-build frontend backend </dev/null >/dev/null 2>&1 || true
  docker compose exec -T nginx nginx -s reload </dev/null >/dev/null 2>&1 || true
}

echo "[deploy] Switching IMAGE_TAG from ${PREV_TAG} -> ${TARGET_TAG}..."
set_env_tag "$TARGET_TAG"

if ! IMAGE_TAG="$TARGET_TAG" docker compose pull frontend backend </dev/null; then
  rollback
  exit 1
fi

if ! IMAGE_TAG="$TARGET_TAG" docker compose up -d --no-build frontend backend </dev/null; then
  rollback
  exit 1
fi

echo "[deploy] Waiting for backend readiness inside container..."
READY="false"
for _ in $(seq 1 30); do
  if docker compose exec -T backend wget -qO- http://127.0.0.1:3000/api/health/ready </dev/null 2>/dev/null | grep -q '"db":"connected"'; then
    READY="true"
    break
  fi
  sleep 2
done

if [[ "$READY" != "true" ]]; then
  echo "[deploy] Backend readiness probe timed out." >&2
  rollback
  exit 1
fi

docker compose exec -T nginx nginx -s reload </dev/null >/dev/null 2>&1 || true

echo "[deploy] Running live HTTPS smoke checks..."
if ! "${SCRIPT_DIR}/smoke-test.sh" --base-url "https://${APP_DOMAIN}" --grafana-url "https://${GRAFANA_DOMAIN}"; then
  echo "[deploy] Live smoke test failed!" >&2
  rollback
  exit 1
fi

docker image prune -f >/dev/null 2>&1 || true
echo "[deploy] Successfully deployed IMAGE_TAG=${TARGET_TAG}."
