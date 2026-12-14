# DevNotes — Self-Hosted Engineering Notes & File Vault

Production-grade DevOps reference implementation built for the **Divistant DevOps Engineer Technical Test**: reproducible AWS provisioning, non-root multi-stage containerization behind Nginx + Let's Encrypt HTTPS, automated S3 backup & verified restore drill, full-stack Prometheus/Loki/Alloy/Grafana observability, and GitHub Actions CI/CD with live smoke-test auto-rollback.

> **Security & Zero-Leak Policy:** No usernames, passwords, JWT secrets, API tokens, or SSH private keys are stored in this repository, documentation, or screenshots. Every runtime secret uses file-based Docker secrets (`*_FILE` -> `/run/secrets/*`), and live evaluation credentials are shared privately out-of-band.

## Live Production Endpoints

| Surface | URL | Purpose |
|---|---|---|
| **DevNotes Web App** | [https://divistant.helmipradita.dev](https://divistant.helmipradita.dev) | React 19 Console UI over HTTPS (Nginx + Certbot TLS 1.2/1.3) |
| **API Reference (Swagger)** | [https://divistant.helmipradita.dev/api/docs](https://divistant.helmipradita.dev/api/docs) | Live OpenAPI 3 specification for `/api/*` routes |
| **System Health & Telemetry** | [https://divistant.helmipradita.dev/status](https://divistant.helmipradita.dev/status) | Live PostgreSQL readiness probe, Prometheus links, & `DRILL_500` console |
| **Grafana Observability** | [https://divistant-grafana.helmipradita.dev](https://divistant-grafana.helmipradita.dev) | Provisioned Prometheus + Loki dashboards (`DevNotes Operations Overview`) |

---

## End-to-End Architecture

```mermaid
flowchart LR
  Dev["Developer (Push / Pull Request)"] -->|"Parallel Verify (BE, FE, TF, Shell)"| GHA["GitHub Actions CI"]
  GHA -->|"Build & Verify Docker Images (PR + main)"| BUILD["Docker Buildx (FE + BE)"]
  BUILD -->|"On main Only: Push :sha Images"| GHCR["ghcr.io/helmipradita/*"]
  GHCR -->|"SSH + scripts/deploy.sh"| EC2

  User["Operator Browser"] -->|"DNS Only A Records"| CF["Cloudflare DNS (helmipradita.dev)"]
  CF -->|"TCP 80/443"| Edge["Nginx 1.27 + Certbot TLS"]

  subgraph EC2["AWS EC2 ap-southeast-2 (Ubuntu 24.04 LTS, 50 GB gp3)"]
    Edge -->|"/"| FE["Frontend (React 19, uid 101)"]
    Edge -->|"/api/* & /metrics"| API["Backend (NestJS 12 + Prisma 7, uid 1001)"]
    API --> PG["PostgreSQL 17 (:5432)"]
    API --> VOL["/app/uploads Persistent Volume"]
    Edge -->|"divistant-grafana.*"| GRAF["Grafana (:3000)"]

    EXP["node / cadvisor / postgres / nginx Exporters"] --> PROM["Prometheus (:9090, 15d)"]
    API --> PROM
    NGXLOG["Nginx / Backend / PG JSON Logs"] --> ALLOY["Grafana Alloy"]
    ALLOY --> LOKI["Loki (:3100, 7d)"]
    PROM --> GRAF
    LOKI --> GRAF

    CRON["Daily Cron 02:00 UTC (scripts/backup.sh)"] -->|"3d Local Retention"| LOCALBAK["/var/backups/devnotes"]
  end

  CRON -->|"IAM Instance Profile (Zero Keys)"| S3["AWS S3 (AES-256, 14d Lifecycle)"]
```

---

## Architecture & Tooling Decisions

| Layer | Selection | Why Chosen |
|---|---|---|
| **Cloud & Region** | AWS EC2 (`ap-southeast-2`, `c7i-flex.large`, 50 GB `gp3`) + `2 GB` swap | Lowest latency major AWS region to Indonesia with mature IAM Instance Profiles, EBS encryption, S3 lifecycle expiration, and AWS Budgets billing guardrails. |
| **IaC & Config** | Terraform + Ansible | Terraform declaratively manages cloud resources (`VPC`, `SG`, `S3`, `IAM`, `EC2`, `EIP`, `Budgets`); Ansible idempotently hardens Ubuntu (`deploy` user, key-only SSH, UFW, Fail2ban, Docker, `02:00 UTC` cron). |
| **Edge Proxy & TLS** | Nginx `1.27-alpine` + Certbot (`nginx-prometheus-exporter`) | Deterministic HTTP-01 webroot renewal, native `stub_status` Prometheus metrics, and structured JSON access/error logging shipped directly into Loki. |
| **Orchestration & Secrets** | Single [`docker-compose.yml`](docker-compose.yml) + Docker `*_FILE` secrets | Runs the full 13-container production stack identically everywhere with zero dev/watch mounts and zero secrets in environment variables. |
| **Application Stack** | React 19 + Vite 8 + Tailwind CSS 4; NestJS 12 + Prisma 7 + PostgreSQL 17 | Minimal multi-stage non-root Alpine images (`uid 101` frontend, `uid 1001` backend), transactional database migrations (`prisma migrate deploy`), Swagger OpenAPI, and `/metrics` + Winston `requestId` correlation. |
| **Backup & DR** | `scripts/backup.sh` + `scripts/restore-drill.sh` -> S3 (`SSE-S3 AES-256`) | Compressed `pg_dump -Fc` + gzip `/app/uploads` + SHA-256 manifest, 3-day local retention, 14-day S3 lifecycle cleanup, and reproducible isolated PostgreSQL 17 restore verification. |
| **Observability** | Prometheus + 4 Exporters + Grafana Alloy + Loki + Grafana | Single-pane metrics and log triage covering Linux host, containers, Nginx edge, PostgreSQL internals, and application `requestId` traces. |
| **CI/CD** | GitHub Actions -> GHCR -> SSH [`scripts/deploy.sh`](scripts/deploy.sh) | Parallel verification & Docker build checks on every PR and push; on `main`, pushes immutable `:sha` images, runs live HTTPS smoke tests, and rolls back automatically on probe failure. |

---

## Documentation & Deliverables Map

| Guide | Scope |
|---|---|
| [`docs/00-task-deliverable-matrix.md`](docs/00-task-deliverable-matrix.md) | Direct compliance mapping across Tasks 1–5 and Deliverables 1–4 |
| [`docs/01-task1-provisioning.md`](docs/01-task1-provisioning.md) | AWS platform rationale, Terraform + Ansible workflow, network diagram, teardown |
| [`docs/02-task2-containerization.md`](docs/02-task2-containerization.md) | Multi-stage non-root Dockerfiles, single Compose topology, DB ERD, HTTPS flow |
| [`docs/03-task3-backup-restore.md`](docs/03-task3-backup-restore.md) | Backup scope, retention lifecycle, DR flowchart, live S3 restore drill transcript |
| [`docs/04-task4-monitoring-logging.md`](docs/04-task4-monitoring-logging.md) | Metrics + LogQL pipeline, `DRILL_500` flow, alerts, SLI/SLO, scaling plan |
| [`docs/05-task5-cicd-pipeline.md`](docs/05-task5-cicd-pipeline.md) | GitHub Actions stages, GHCR release promotion, SSH auto-rollback sequence |
| [`docs/06-cli-reference.md`](docs/06-cli-reference.md) | Day-to-day CLI operations reference |
| [`docs/screenshots/`](docs/screenshots/) | Captured live HTTPS interface screenshots (strictly credential-free) |

### Component Guides

- [`backend/README.md`](backend/README.md) — NestJS API routes, Prisma 7 adapter, Winston logging, tests, Dockerfile
- [`frontend/README.md`](frontend/README.md) — React 19 routes, Graphite Console UI design contract, Vitest suite
- [`infra/README.md`](infra/README.md) — Terraform modules (`vpc`, `sg`, `s3`, `iam`, `compute`, `budget`) & Ansible roles
- [`observability/README.md`](observability/README.md) — Nginx TLS templates, Prometheus scrape/alert rules, Loki, Alloy, Grafana provisioning
- [`scripts/README.md`](scripts/README.md) — Secret generator, Certbot TLS bootstrap, backup, restore drill, deploy rollback, smoke tests

## Repository Layout

```text
divistant-devops-test/
├── .github/workflows/deploy.yml   # Parallel PR/main CI, GHCR push & SSH auto-rollback deploy
├── backend/                       # NestJS 12 API, Prisma 7, PostgreSQL 17, Swagger, /metrics
├── frontend/                      # React 19 + Vite 8 + Tailwind 4 Graphite Console SPA
├── infra/
│   ├── terraform/                 # VPC, SG, S3 (AES-256 + 14d lifecycle), IAM, EC2, EIP, Budgets
│   └── ansible/                   # Idempotent Ubuntu 24.04 hardening, Docker, TLS & 02:00 UTC cron
├── observability/                 # Nginx + Certbot, Prometheus + alerts, Loki, Alloy, Grafana
├── scripts/                       # Bootstrap, TLS, S3 backup, isolated restore drill, deploy, smoke tests
├── docs/                          # Compliance matrix, Task 1-5 runbooks, CLI reference & screenshots
├── docker-compose.yml             # Single production stack orchestrating all 13 containers
├── DESIGN.md                      # Graphite Console design tokens, UI adaptations & Stitch matrix
└── .env.example                   # Non-secret environment variable template
```

---

## Quick Verification & Deployment

### Local Verification Gates

```bash
# Backend checks
cd backend
npm ci && npm run prisma:generate && npm run typecheck && npm run test && npm run build

# Frontend checks
cd ../frontend
npm ci && npm run typecheck && npm run test && npm run build

# Infrastructure & script validation
cd ../infra/terraform
terraform fmt -check && terraform init -backend=false && terraform validate
cd ../..
bash -n scripts/*.sh
```

### Local Full-Stack Docker Evaluation (Optional HTTP Mode)

To run the complete 13-container production stack locally without Let's Encrypt TLS:

1. Initialize local secrets inside `./.secrets` via [`scripts/init-secrets.sh`](scripts/init-secrets.sh) (`--dir ./.secrets --auto`).
2. Copy `.env.example` to `.env` with `APP_DOMAIN=localhost`, `GRAFANA_DOMAIN=grafana.localhost`, `HTTP_PORT=8088`, `FORCE_HTTP=true`, `COOKIE_SECURE=false`.
3. Start the stack with `docker compose up -d --build` and inspect `http://localhost:8088` and `http://grafana.localhost:8088`.

### AWS Production Bootstrap Summary

1. Provision cloud resources in `infra/terraform/` (`terraform apply`) and update Cloudflare `DNS Only` A records to the Elastic IP output.
2. Harden Ubuntu 24.04 LTS twice with Ansible (`infra/ansible/playbook.yml`) to confirm `changed=0`.
3. Clone to `/opt/devnotes`, initialize `/etc/devnotes/secrets/` via [`scripts/init-secrets.sh`](scripts/init-secrets.sh), configure non-secret `.env`, run `docker compose up -d --build`, and issue Let's Encrypt certificates via [`scripts/init-tls.sh`](scripts/init-tls.sh).
4. Validate with [`scripts/smoke-test.sh`](scripts/smoke-test.sh) and [`scripts/restore-drill.sh`](scripts/restore-drill.sh).
5. When evaluation completes, remove all AWS resources with `terraform destroy` inside `infra/terraform/`.
