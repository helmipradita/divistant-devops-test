# Task 5 — CI/CD Pipeline (`GitHub Actions` + `GHCR` + Auto-Rollback)

Automated build, test, infrastructure validation, container registry publishing, and zero-manual-intervention SSH deployment pipeline.

## 1. Pipeline Stages ([`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml))

1. **`verify` (Quality & IaC Gate):**
   - **Backend:** `npm ci`, `npm run prisma:generate`, `npm run typecheck`, `npm run test` (Vitest + SWC), `npm run build`.
   - **Frontend:** `npm ci`, `npm run typecheck`, `npm run test` (Vitest + Testing Library), `npm run build`.
   - **Terraform:** `terraform fmt -check`, `terraform init -backend=false`, `terraform validate`.
2. **`build-and-push` (Immutable GHCR Artifacts):**
   - Runs on `main` only after `verify` passes.
   - Builds and pushes multi-stage non-root images to `ghcr.io/helmipradita/devnotes-backend` and `devnotes-frontend` tagged with both `${{ github.sha }}` and `latest` using GitHub Actions Buildx cache.
3. **`deploy` (SSH Rollout + Smoke Test + Auto-Rollback):**
   - Connects via dedicated key (`SSH_PRIVATE_KEY` secret) as non-root `deploy` user to `/opt/devnotes`.
   - Pulls `main` changes, logs in to GHCR with short-lived `${{ secrets.GITHUB_TOKEN }}`, executes [`scripts/deploy.sh`](../scripts/deploy.sh) `<sha>`, and logs out of GHCR.

## 2. Deployment & Rollback Sequence

```mermaid
sequenceDiagram
  participant Dev as "Developer (git push main)"
  participant GHA as "GitHub Actions"
  participant GHCR as "ghcr.io Registry"
  participant EC2 as "AWS EC2 (/opt/devnotes)"

  Dev->>GHA: "Push commit to main"
  GHA->>GHA: "verify: FE+BE typecheck/test/build + terraform validate"
  GHA->>GHCR: "build-and-push: sha & latest images"
  GHA->>EC2: "SSH deploy: git pull + docker login + ./scripts/deploy.sh sha"
  EC2->>GHCR: "Pull frontend & backend :sha images"
  EC2->>EC2: "Update IMAGE_TAG + docker compose up -d (migrate + seed)"
  EC2->>EC2: "Run live HTTPS scripts/smoke-test.sh"
  alt Smoke test passes
    EC2-->>GHA: "200 OK -> Prune dangling images"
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
