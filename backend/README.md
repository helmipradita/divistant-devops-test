# DevNotes Backend (`NestJS 12` + `Prisma 7.10.1` + `PostgreSQL 17`)

REST API and observability service for **DevNotes**, built with NestJS `12.6.3`, Prisma ORM `7.10.1` (`@prisma/adapter-pg` + `pg`), Winston structured JSON logging, and `prom-client` Prometheus metrics.

## Architecture & Security

- **File-Based Secrets Only (`*_FILE`):** Runtime secrets (`APP_ADMIN_USER_FILE`, `APP_ADMIN_PASSWORD_FILE`, `JWT_SECRET_FILE`, `POSTGRES_USER_FILE`, `POSTGRES_PASSWORD_FILE`) are loaded exclusively via mounted secret files (`/run/secrets/*`) in [`src/common/secrets.ts`](src/common/secrets.ts). No credentials are stored in source, Compose, or docs.
- **Persistent Uploads (`/app/uploads`):** Multer memory upload with extension/MIME allowlist, filename sanitization, SHA-256 digest calculation, 10 MB size cap, path traversal guard, and `X-Content-Type-Options: nosniff` on download.
- **Observability:**
  - `RequestIdMiddleware` attaches `X-Request-Id` (`req_<hex>`), emits structured JSON access logs (`service: "devnotes-api"`, `requestId`, `method`, `path`, `statusCode`, `durationMs`), and updates Prometheus HTTP counters and latency histograms.
  - `POST /api/status/drill-500` emits a controlled `500` Winston JSON error trace (`code: "DRILL_500"`) for Loki LogQL verification.
  - Swagger OpenAPI docs are served at `/api/docs`.

## API Endpoints

| Route | Auth | Purpose |
|---|---|---|
| `POST /api/auth/login` | Public | Verify credentials and issue `devnotes_session` `HttpOnly` JWT cookie |
| `POST /api/auth/logout` | Public | Clear session cookie |
| `GET /api/auth/me` | JWT | Return active operator profile |
| `PATCH /api/auth/password` | JWT | Update operator password (`>= 12` chars) |
| `GET /api/auth/meta` | Public | Non-secret platform specifications for `/login` |
| `GET/POST /api/notes` | JWT | List/filter/create Markdown notes |
| `GET/PATCH/DELETE /api/notes/:id` | JWT | Fetch, update, soft-delete, or permanently delete note |
| `POST /api/notes/:id/restore` | JWT | Restore soft-deleted note within undo window |
| `GET/POST /api/files` | JWT | List or upload attachments (`10 MB` cap) to `UPLOADS_DIR` |
| `GET /api/files/:id/download` | JWT | Download attachment with `nosniff` header |
| `DELETE /api/files/:id` | JWT | Remove attachment record and file on disk |
| `GET /api/backups` | JWT | Sync disk manifests and list backup retention policy & snapshots |
| `POST /api/backups/:snapshotId/verify` | JWT | Verify snapshot SHA-256 integrity |
| `GET /api/health/live` | Public | Container liveness probe |
| `GET /api/health/ready` | Public | PostgreSQL latency (`SELECT 1`) + `UPLOADS_DIR` writability probe |
| `POST /api/status/drill-500` | JWT | Trigger synthetic `500` error log for Loki |
| `GET /api/status/environment` | JWT | Non-secret runtime metadata |
| `GET /metrics` | Public | Prometheus scrape endpoint |

## Local Commands

```bash
npm install
npm run prisma:generate
npm run typecheck
npm run test
npm run build
```

## Multi-Stage Non-Root Container

[`Dockerfile`](Dockerfile) builds a multi-stage `node:22-alpine` image running as non-root `uid 1001` (`devnotes`). On container startup, [`docker-entrypoint.sh`](docker-entrypoint.sh) executes `./node_modules/.bin/prisma migrate deploy`, runs the idempotent `node dist/prisma/seed.js` script, and starts `exec node dist/src/main.js`.

```mermaid
flowchart LR
  Entry["docker-entrypoint.sh (uid 1001)"] -->|"prisma migrate deploy"| DB["PostgreSQL 17"]
  Entry -->|"seed.js (from /run/secrets/*)"| DB
  Entry -->|"exec node dist/src/main.js"| API["NestJS REST API (:3000)"]
  API -->|"/api/files/*"| VOL["/app/uploads Volume"]
  API -->|"/metrics & JSON logs"| OBS["Prometheus + Alloy/Loki"]
```

```bash
docker build -t devnotes-backend:local .
docker run --rm --entrypoint id devnotes-backend:local
```
