# Task 2 — Containerization & Production Deployment

Full-stack container architecture, Dockerfile hardening, single Compose orchestration, and database/edge TLS flows for **DevNotes**.

## 1. Multi-Stage Non-Root Dockerfiles

| Service | Stages | Base Runtime Image | Non-Root User | Healthcheck |
|---|---|---|---|---|
| **Frontend** ([`frontend/Dockerfile`](../frontend/Dockerfile)) | `deps` -> `builder` -> `runner` | `nginxinc/nginx-unprivileged:1.27-alpine` | `uid 101` (`nginx`) | `wget -qO- http://127.0.0.1:8080/healthz` |
| **Backend** ([`backend/Dockerfile`](../backend/Dockerfile)) | `deps` -> `builder` -> `prod-deps` -> `runner` | `node:22-alpine` | `uid 1001` (`devnotes`) | `wget -qO- http://127.0.0.1:3000/api/health/live` |

### Key Container Best Practices
- Strict `.dockerignore` files exclude `node_modules`, build caches, tests, `.env*`, and `.secrets/`.
- Backend startup entrypoint ([`backend/docker-entrypoint.sh`](../backend/docker-entrypoint.sh)) executes `./node_modules/.bin/prisma migrate deploy` and idempotent `node dist/prisma/seed.js` before replacing PID 1 with `exec node dist/src/main.js`.
- **File-Based Docker Secrets (`*_FILE`):** Credentials are mounted solely into `/run/secrets/*` via top-level `secrets:` in [`docker-compose.yml`](../docker-compose.yml) — zero passwords exist in environment variables, images, or Compose definitions.

## 2. Single Production `docker-compose.yml` Topology

- **Network Isolation:** Only `nginx` publishes ports `80` and `443` to the host. `postgres`, `backend`, `frontend`, `prometheus`, `loki`, `alloy`, `grafana`, and all 4 exporters communicate strictly over the internal `devnotes_net` bridge.
- **Persistent Volumes:** `postgres_data`, `uploads_data` (`/app/uploads`), `certbot_www`, `certbot_conf`, `prometheus_data`, `loki_data`, `alloy_data`, and `grafana_data`.
- **Nginx + Certbot Auto-TLS:** [`observability/nginx/docker-entrypoint-tls.sh`](../observability/nginx/docker-entrypoint-tls.sh) renders HTTP/ACME mode before initial certificate issuance and automatically switches to [`https.conf.template`](../observability/nginx/templates/https.conf.template) (TLSv1.2/TLSv1.3, HTTP->HTTPS `301`, HSTS) once certificates exist in `/etc/letsencrypt/live/`.

## 3. Database Entity-Relationship Diagram

```mermaid
erDiagram
  USER ||--o{ NOTE : authors
  NOTE ||--o{ ATTACHMENT : links

  USER {
    string id PK
    string username UK
    string passwordHash
    string role
    datetime lastLoginAt
  }

  NOTE {
    string id PK
    string slug UK
    string title
    text body
    enum category
    boolean pinned
    datetime deletedAt
    string authorId FK
  }

  ATTACHMENT {
    string id PK
    string noteId FK
    string originalName
    string storedName UK
    string mimeType
    int sizeBytes
    string sha256
  }

  BACKUP_SNAPSHOT {
    string id PK
    string snapshotId UK
    int dbDumpBytes
    int uploadsBytes
    string sha256
    string storeLocation
    string status
    datetime verifiedAt
  }
```

## 4. Edge Routing & Request Flow

```mermaid
sequenceDiagram
  participant Client as "Browser (HTTPS)"
  participant Edge as "Nginx 1.27 (:443 TLS)"
  participant FE as "Frontend (nginx:8080)"
  participant API as "Backend (NestJS:3000)"
  participant DB as "PostgreSQL 17"

  Client->>Edge: "GET /"
  Edge->>FE: "Proxy static React SPA"
  FE-->>Client: "200 index.html + hashed assets"

  Client->>Edge: "POST /api/auth/login"
  Edge->>API: "Proxy + X-Forwarded-Proto https"
  API->>DB: "Verify bcrypt passwordHash"
  DB-->>API: "User row"
  API-->>Client: "200 + HttpOnly JWT cookie + X-Request-Id"
```
