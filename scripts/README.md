# Operational Scripts (`scripts/`)

Reproducible bootstrap, backup/restore, deployment, and verification scripts for **DevNotes**.

| Script | Purpose |
|---|---|
| [`init-secrets.sh`](init-secrets.sh) | Idempotently creates directory (`0700`) and all 7 file-based Docker secrets (`app_admin_*`, `jwt_secret`, `postgres_*`, `grafana_admin_*`) using OpenSSL CSPRNG (`--auto`) or hidden interactive prompts |
| [`init-tls.sh`](init-tls.sh) | Obtains Let's Encrypt certificates for `APP_DOMAIN` and `GRAFANA_DOMAIN` via Certbot webroot and reloads Nginx into HTTPS mode |
| [`backup.sh`](backup.sh) | Runs `pg_dump -Fc` + `/app/uploads` gzip archive + SHA-256 manifest, uploads to S3 (`--sse AES256`) via IAM Instance Profile, and enforces 3-day local retention |
| [`restore-drill.sh`](restore-drill.sh) | Pulls snapshot from S3, verifies `sha256sum`, restores into an isolated temporary PostgreSQL 17 container and folder, verifies row counts and attachment hashes, and removes container + anonymous volumes (`docker rm -fv`) + temp dir |
| [`deploy.sh`](deploy.sh) | Pulls tagged GHCR images, updates `.env`, rolls out `frontend`/`backend`, reloads Nginx resolver, runs live HTTPS `smoke-test.sh`, and rolls back automatically on failure |
| [`smoke-test.sh`](smoke-test.sh) | Verifies SPA root, `/api/health/live`, `/api/health/ready`, `/metrics`, `/api/docs`, Grafana health, and internal Prometheus/Loki targets |

```mermaid
flowchart LR
  Bootstrap["init-secrets.sh + init-tls.sh"] --> Stack["Live Compose Stack"]
  Stack -->|"02:00 UTC Cron"| Backup["backup.sh (3d Local + S3 14d)"]
  Backup -->|"Isolated Drill"| Drill["restore-drill.sh (Verify & Cleanup)"]
  CICD["GitHub Actions SSH"] --> Deploy["deploy.sh (Smoke Test & Auto-Rollback)"]
  Deploy --> Smoke["smoke-test.sh"]
```
