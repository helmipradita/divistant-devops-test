#!/bin/sh
set -eu

TEMPLATE_DIR="/etc/nginx/devnotes-templates"
TARGET_CONF="/etc/nginx/conf.d/default.conf"

APP_DOMAIN="${APP_DOMAIN:-localhost}"
GRAFANA_DOMAIN="${GRAFANA_DOMAIN:-grafana.localhost}"
export APP_DOMAIN GRAFANA_DOMAIN

APP_CERT="/etc/letsencrypt/live/${APP_DOMAIN}/fullchain.pem"
APP_KEY="/etc/letsencrypt/live/${APP_DOMAIN}/privkey.pem"
GRAFANA_CERT="/etc/letsencrypt/live/${GRAFANA_DOMAIN}/fullchain.pem"
GRAFANA_KEY="/etc/letsencrypt/live/${GRAFANA_DOMAIN}/privkey.pem"

if [ "${FORCE_HTTP:-false}" != "true" ] \
  && [ -f "$APP_CERT" ] && [ -f "$APP_KEY" ] \
  && [ -f "$GRAFANA_CERT" ] && [ -f "$GRAFANA_KEY" ]; then
  echo "[devnotes-nginx] TLS certificates detected; rendering HTTPS configuration for ${APP_DOMAIN} and ${GRAFANA_DOMAIN}"
  envsubst '${APP_DOMAIN} ${GRAFANA_DOMAIN}' < "${TEMPLATE_DIR}/https.conf.template" > "$TARGET_CONF"
else
  echo "[devnotes-nginx] Rendering HTTP/ACME configuration for ${APP_DOMAIN} and ${GRAFANA_DOMAIN}"
  envsubst '${APP_DOMAIN} ${GRAFANA_DOMAIN}' < "${TEMPLATE_DIR}/http.conf.template" > "$TARGET_CONF"
fi
