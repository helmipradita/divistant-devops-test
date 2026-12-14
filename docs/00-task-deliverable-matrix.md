# Divistant DevOps Engineer Technical Test — Task & Deliverable Matrix

Checklist pemetaan langsung seluruh **Tasks (1–5)** dan **Deliverables (1–4)** dari spesifikasi resmi Technical Test ke implementasi dan dokumentasi repository.

## Tasks Compliance Matrix

### 1. Provisioning Linux Server
- [x] **Server Virtual Linux Publik:** EC2 Ubuntu 24.04 LTS di AWS (`ap-southeast-2`) dengan Elastic IP publik & Security Group terbatas (`22, 80, 443`).
- [x] **Alasan Pemilihan Platform & Metode:** Terdokumentasi di `README.md` & `docs/01-task1-provisioning.md` (AWS + Terraform + Ansible + diagram arsitektur Mermaid).
- [x] **Reproducible Infrastructure:** `infra/terraform/` (`vpc.tf`, `iam.tf`, `s3.tf`, `compute.tf`, `budget.tf`) + `infra/ansible/` (`playbook.yml` idempotent, verifikasi run ke-2, tanpa secret hardcoded).

### 2. Containerization & Deployment
- [x] **Aplikasi Berbasis Database:** DevNotes (React 19 + Vite 8 + Tailwind 4 + NestJS + Prisma 7 + PostgreSQL 17).
- [x] **Dockerfile Best Practices:** Multi-stage build, Alpine minimal image, non-root user (`uid 101` frontend / `uid 1001` backend), `.dockerignore`, explicit `HEALTHCHECK`.
- [x] **Single `docker-compose.yml` Stack:** Seluruh komponen (Nginx, Certbot, Frontend, Backend, PostgreSQL, Monitoring & Logging) berjalan dalam **1 file** `docker-compose.yml` mode produksi penuh (tanpa dev watch/hot reload), menggunakan Docker file secrets (`*_FILE`).
- [x] **Dapat Diakses via Browser (HTTPS):** `https://divistant.helmipradita.dev` melalui Nginx + Let's Encrypt Certbot.

### 3. Backup & Restore Strategy
- [x] **Cakupan Database + Data Aplikasi:** Backup mencakup PostgreSQL (`pg_dump -Fc`) dan volume attachment (`/app/uploads` dalam `.tar.gz`) + checksum `sha256sum`.
- [x] **Otomatis Terjadwal:** Cron harian (`02:00 UTC`) dikelola Ansible via `scripts/backup.sh`.
- [x] **Efisiensi Storage & Retensi:** Kompresi dump + arsip gzip, retensi **3 hari lokal** (auto-prune), dan upload aman via IAM Instance Profile ke AWS S3 dengan **14 hari Lifecycle expiration** + enkripsi SSE-S3 AES-256.
- [x] **Demonstrasi Restore Sukses:** Eksekusi `scripts/restore-drill.sh` (pull S3 -> verifikasi SHA-256 -> restore ke DB & folder terisolasi -> verifikasi jumlah baris & checksum -> cleanup), bukti output tersimpan di `docs/03-task3-backup-restore.md`.

### 4. Monitoring & Logging
- [x] **Monitoring Seluruh Stack (Server, Nginx, Database, Aplikasi):** Prometheus + Node Exporter + cAdvisor + Postgres Exporter + Nginx Prometheus Exporter + endpoint `/metrics` & `/api/health/ready` + Grafana dashboard terotomasi.
- [x] **Health Status & Resource Utilization:** CPU, RAM, disk, network, status container, koneksi PostgreSQL, dan HTTP latency/status Nginx.
- [x] **Logging & Troubleshooting Error:** Nginx JSON access/error logs + backend Winston JSON logs (`requestId`) + PostgreSQL logs dikumpulkan oleh Grafana Alloy ke Loki; uji drill error `500` via `/api/status/drill-500` untuk pelacakan LogQL.
- [x] **Penjelasan Skenario Production:** Tersedia lengkap di `docs/04-task4-monitoring-logging.md` (alerting thresholds, SLI/SLO, incident triage flow, retention, dan horizontal scaling strategy).

### 5. CI/CD Pipeline
- [x] **Otomasi Build, Test & Deploy:** [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) (parallel `verify-backend`, `verify-frontend`, `verify-infra` (`terraform fmt/validate` + `bash -n`) -> parallel Docker builds on PR & `main` -> immutable `:sha` push ke GHCR on `main` -> SSH deploy via [`scripts/deploy.sh`](../scripts/deploy.sh) + Prisma migrate -> live `smoke-test.sh` & auto-rollback).

---

## Deliverables Checklist

| No | Deliverable | Lokasi / Bukti | Status |
|---|---|---|---|
| 1 | Git Repository terstruktur rapi | Public repository `helmipradita/divistant-devops-test` (Zero-Leak) | [x] |
| 2 | Dokumentasi (`README.md`) | `README.md`, per-folder `README.md`, `docs/01-`..`06-` + Mermaid diagrams | [x] |
| 3 | Akses Server & Monitoring Dashboard | URL HTTPS App + Grafana aktif; **kredensial dikirim privat via email saja (nol di repo)** | [x] |
| 4 | Screenshot / Demo | Bukti komponen live di `docs/screenshots/` | [x] |
