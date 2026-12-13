#!/usr/bin/env bash
set -euo pipefail

STAGING_ARG=""

usage() {
  cat <<'EOF'
Usage: scripts/init-tls.sh [--staging]

Bootstrap Let's Encrypt certificates via Certbot webroot for APP_DOMAIN and
GRAFANA_DOMAIN, then restart Nginx to enable HTTPS TLS termination.

Requires .env (or exported env vars) with APP_DOMAIN, GRAFANA_DOMAIN, TLS_EMAIL.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --staging)
      STAGING_ARG="--staging"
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

if [[ -f ".env" ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

APP_DOMAIN="${APP_DOMAIN:-}"
GRAFANA_DOMAIN="${GRAFANA_DOMAIN:-}"
TLS_EMAIL="${TLS_EMAIL:-}"

if [[ -z "$APP_DOMAIN" || -z "$GRAFANA_DOMAIN" || -z "$TLS_EMAIL" ]]; then
  echo "Error: APP_DOMAIN, GRAFANA_DOMAIN, and TLS_EMAIL must be set in .env or environment." >&2
  exit 1
fi

if [[ "$TLS_EMAIL" == "ops@example.com" ]]; then
  echo "Error: Set a real TLS_EMAIL in .env before requesting Let's Encrypt certificates." >&2
  exit 1
fi

echo "Ensuring Nginx edge container is running for ACME HTTP-01 challenge..."
docker compose up -d postgres backend frontend grafana nginx

issue_cert() {
  local domain="$1"
  echo "Requesting Let's Encrypt certificate for ${domain}..."
  docker compose run --rm --entrypoint certbot certbot certonly \
    --webroot \
    -w /var/www/certbot \
    --cert-name "$domain" \
    -d "$domain" \
    --email "$TLS_EMAIL" \
    --agree-tos \
    --no-eff-email \
    --non-interactive \
    --keep-until-expiring \
    ${STAGING_ARG}
}

issue_cert "$APP_DOMAIN"
issue_cert "$GRAFANA_DOMAIN"

echo "Restarting Nginx to switch to HTTPS template..."
docker compose restart nginx
sleep 3
docker compose exec -T nginx nginx -t
echo "TLS bootstrap complete for https://${APP_DOMAIN} and https://${GRAFANA_DOMAIN}."
