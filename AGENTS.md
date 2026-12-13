# Repository Engineering & Agent Guidelines — `divistant-devops-test`

## 1. Product Overview (`DevNotes`)
- **Purpose:** Self-hosted Engineering Notes & File Vault built cleanly to satisfy every DevOps Technical Test requirement (IaC provisioning, full containerization, automated backup/restore, end-to-end monitoring/logging, and CI/CD).
- **Stack:**
  - **Frontend (`frontend/`):** Pure React 19 + Vite 8 + Tailwind CSS 4 (NOT Next.js), served via multi-stage non-root `nginxinc/nginx-unprivileged` (`uid 101`).
  - **Backend (`backend/`):** NestJS `12.6.3` + Prisma `7.10.1` (`@prisma/adapter-pg` + `pg` + `prisma.config.ts`) + PostgreSQL `17`, running as non-root `uid 1001` with Swagger (`/api/docs`), Prometheus (`/metrics`), Winston JSON logging (`requestId`), and persistent `/app/uploads`.
  - **Edge & Observability (`observability/`):** Nginx (`nginx:1.27-alpine`) + Certbot Let's Encrypt TLS + `nginx-prometheus-exporter` + Prometheus + Node Exporter + cAdvisor + Postgres Exporter + Loki + Grafana Alloy + Grafana (auto-provisioned datasources & dashboards).
  - **Infrastructure (`infra/`):** Terraform (`infra/terraform/`) + Ansible (`infra/ansible/`) targeting AWS (`ap-southeast-2`, Ubuntu 24.04 LTS, 50 GB `gp3`, AWS Budgets guardrails).

## 2. Hard Security & Credential Invariants (Zero-Leak)
- **Zero Credential Exposure:** NEVER write any literal username, password, API token, JWT secret, or private key in `README.md`, `docs/*.md`, `AGENTS.md`, `DESIGN.md`, `docker-compose.yml`, `.env.example`, `.env`, or frontend/backend source code.
- **File-Based Docker Secrets Only (`*_FILE`):** All sensitive values — App Admin credentials, PostgreSQL credentials, Grafana credentials, and JWT secret — MUST be read exclusively via Docker secrets mounted at `/run/secrets/*` (host storage at `/etc/devnotes/secrets/` in production or `.secrets/` locally, mode `0600`, strictly excluded from Git and `.env`).
- **UI & API Auth Discipline:**
  - `/login` renders neutral empty inputs with generic placeholders (`Enter username`, `Enter password`) — never prefill or display default credentials.
  - Topbar user badge displays the currently authenticated username dynamically from `GET /api/auth/me`.
- **Template Parity:** Every secret or environment configuration has a tracked non-secret `.example` template (`.env.example`, `terraform.tfvars.example`, `inventory.ini.example`).
- **Least-Privilege AWS Access:** EC2 accesses the private S3 backup bucket exclusively via an IAM Role + Instance Profile (zero static AWS keys on the server). Local Terraform runs rely on `AWS_PROFILE` env var or gitignored `terraform.tfvars`, never hardcoded in `.tf` files.

## 3. Architecture & Compose Invariants
- **Single `docker-compose.yml` (Full Production Build Only):** Exactly ONE `docker-compose.yml` exists at the repository root. Never add `docker-compose.dev.yml` / `.prod.yml`, Vite dev servers, `nest --watch`, hot reload, or source bind mounts.
- **Nginx + Certbot (Never Caddy):** Edge HTTP/HTTPS termination and reverse proxy routing use `nginx:1.27-alpine` + `certbot/certbot` (`webroot` ACME) + JSON structured logs shipped to Loki via Alloy.
- **Multi-Stage Non-Root Containers:** Frontend (`uid 101`) and Backend (`uid 1001`) Dockerfiles must be multi-stage, minimal Alpine images running non-root with explicit container `HEALTHCHECK`.
- **Backup & Restore:** Automated daily `02:00 UTC` cron running compressed `pg_dump -Fc` + `tar -czf` of `/app/uploads` + `sha256sum`, enforcing 3-day local retention and 14-day S3 Lifecycle expiration (`SSE-S3` AES-256), plus a reproducible isolated restore drill (`scripts/restore-drill.sh`).

## 4. Verification & Documentation Standards
- Before pushing: verify TypeScript checks, unit tests, Docker multi-stage builds, `terraform fmt -check`, `terraform validate`, zero-leak grep scans across tracked files, and valid Markdown/Mermaid syntax.
- Maintain a concise `README.md` in each major subfolder (`frontend/`, `backend/`, `infra/`, `observability/`, `scripts/`) plus structured task runbooks in `docs/`.
- Git commits follow Conventional Commits with **zero** AI attribution footers.
