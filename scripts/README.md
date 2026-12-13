# Operational Scripts (`scripts/`)

Reproducible bootstrap and verification scripts for **DevNotes**.

| Script | Purpose |
|---|---|
| [`init-secrets.sh`](init-secrets.sh) | Idempotently creates directory (`0700`) and all 7 file-based Docker secrets (`app_admin_*`, `jwt_secret`, `postgres_*`, `grafana_admin_*`) using OpenSSL CSPRNG (`--auto`) or hidden interactive prompts |
| [`init-tls.sh`](init-tls.sh) | Obtains Let's Encrypt certificates for `APP_DOMAIN` and `GRAFANA_DOMAIN` via Certbot webroot and reloads Nginx into HTTPS mode |
| [`smoke-test.sh`](smoke-test.sh) | Verifies SPA root, `/api/health/live`, `/api/health/ready`, `/metrics`, `/api/docs`, Grafana health, and internal Prometheus/Loki targets |

> Automated `backup.sh`, `restore-drill.sh`, and `deploy.sh` scripts are added in Phases 6 and 7.
