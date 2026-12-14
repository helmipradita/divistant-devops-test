# Task 5 — CI/CD Pipeline (`GitHub Actions` + `GHCR` + Auto-Rollback)

Parallel verification, pull-request Docker build checks, immutable container registry publishing, and zero-manual-intervention SSH deployment pipeline.

## 1. Pipeline Triggers & Stages ([`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml))

Runs automatically on every **`pull_request`** and **`push`** targeting `main` (plus `workflow_dispatch`), with PR concurrency cancelling superseded runs and `prod-deploy` concurrency serializing live EC2 rollouts (`cancel-in-progress: false`).

### Stage 1 — Parallel Verification (`PR` + `main`)
1. **`verify-backend`:** `npm ci`, `npm run prisma:generate`, `npm run typecheck`, `npm run test` (Vitest + SWC), `npm run build`.
2. **`verify-frontend`:** `npm ci`, `npm run typecheck`, `npm run test` (Vitest + Testing Library), `npm run build`.
3. **`verify-infra`:** `terraform fmt -check`, `terraform init -backend=false`, `terraform validate`, and `bash -n scripts/*.sh`.

### Stage 2 — Parallel Docker Builds (`PR` build-only + `main` push to GHCR)
4. **`build-backend` (`needs: [verify-backend]`):** Builds the multi-stage non-root backend image with scoped GitHub Actions Buildx cache (`scope=backend`). On `main`, logs in to GHCR and pushes `ghcr.io/helmipradita/devnotes-backend:${{ github.sha }}` and `:latest`. On pull requests, validates the full Docker build without logging in or pushing.
5. **`build-frontend` (`needs: [verify-frontend]`):** Same pattern (`scope=frontend`), passing `VITE_GRAFANA_URL=https://divistant-grafana.helmipradita.dev` and building/pushing `ghcr.io/helmipradita/devnotes-frontend`.

### Stage 3 — Production Rollout (`main` Only)
6. **`deploy` (`needs: [verify-infra, build-backend, build-frontend]`):**
   - Connects as non-root `deploy` user via `SSH_PRIVATE_KEY` secret to `/opt/devnotes`.
   - Pulls `main`, logs in to GHCR with `${{ secrets.GITHUB_TOKEN }}` (`trap 'docker logout ghcr.io' EXIT`), executes [`scripts/deploy.sh`](../scripts/deploy.sh) `<sha>` (updates `.env`, pulls tagged images, restarts `frontend`/`backend`, reloads Nginx resolver, runs `scripts/smoke-test.sh`, and rolls back automatically on failure), and verifies public HTTPS `/api/health/ready` from the runner.

## 2. Pipeline Graph & Deployment Sequence

```mermaid
flowchart LR
  Trigger["Push or Pull Request (main)"] --> VB["verify-backend"]
  Trigger --> VF["verify-frontend"]
  Trigger --> VI["verify-infra (TF + Shell)"]

  VB --> BB["build-backend (Docker Buildx)"]
  VF --> BF["build-frontend (Docker Buildx)"]

  BB -->|"push on main only"| GHCR["ghcr.io (:sha + :latest)"]
  BF -->|"push on main only"| GHCR
  VI --> DEP{"push to main?"}
  GHCR --> DEP
  DEP -->|"Yes"| SSH["deploy (EC2 SSH + smoke-test + rollback)"]
  DEP -->|"PR Only"| DONE["PR Checks Complete (No Push / Deploy)"]
```

```mermaid
sequenceDiagram
  participant Dev as "Developer (git push main)"
  participant GHA as "GitHub Actions"
  participant GHCR as "ghcr.io Registry"
  participant EC2 as "AWS EC2 (/opt/devnotes)"

  Dev->>GHA: "Push commit to main"
  GHA->>GHA: "Parallel verify-backend, verify-frontend, verify-infra"
  GHA->>GHCR: "Parallel build-backend & build-frontend (:sha & :latest)"
  GHA->>EC2: "SSH deploy: git pull + docker login + ./scripts/deploy.sh sha"
  EC2->>GHCR: "Pull frontend & backend :sha images"
  EC2->>EC2: "Update IMAGE_TAG + up -d (migrate + seed) + nginx reload"
  EC2->>EC2: "Run live HTTPS scripts/smoke-test.sh"
  alt Smoke test passes
    EC2-->>GHA: "Prune dangling images + runner verifies APP_URL/api/health/ready"
  else Smoke test fails
    EC2->>EC2: "Auto-rollback IMAGE_TAG to previous release + restart"
    EC2-->>GHA: "Exit 1 (Deployment failed safely)"
  end
```

## 3. Required Repository Secrets (`GitHub Actions`)

| Secret Name | Purpose |
|---|---|
| `SSH_HOST` | EC2 Elastic IP address |
| `SSH_USER` | Non-root deployment user (`deploy`) |
| `SSH_PRIVATE_KEY` | Dedicated ED25519 private key matching EC2 `authorized_keys` |
| `APP_URL` | Public HTTPS application URL (`https://divistant.helmipradita.dev`) |
