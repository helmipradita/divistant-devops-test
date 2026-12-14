# Task 3 — Backup & Restore Strategy (`PostgreSQL 17` + `/app/uploads` + `AWS S3`)

Automated compressed backup, off-site encrypted S3 storage, strict retention lifecycle, and isolated end-to-end restore drill runbook for **DevNotes**.

## 1. Backup Scope & Storage Efficiency

| Component | Artifact & Method | Why Chosen |
|---|---|---|
| **PostgreSQL 17 Database** | `pg_dump -Fc` (`db.dump`) | Binary custom format enables built-in compression, parallel restore, and selective table recovery without plain-SQL bloat. |
| **Uploaded Attachments** | `tar -czf` of `/app/uploads` (`uploads.tar.gz`) | Preserves file structure cleanly while deduplicating metadata overhead inside a single gzip bundle (`<snapshotId>.tar.gz`). |
| **Integrity Verification** | `sha256sum` + `manifest.json` | Guarantees archive integrity before any restore attempt and feeds [`GET /api/backups`](../backend/src/backups/backups.service.ts) and `POST /api/backups/:snapshotId/verify`. |
| **Automation Schedule** | Daily `02:00 UTC` host cron (`backup_cron` role) | Provisioned idempotently by Ansible to run `/opt/devnotes/scripts/backup.sh` and prune local archives older than 3 days (confirmed live via scheduled `2026-12-14T0200Z` S3 snapshot and `/backups` ledger). |
| **Off-Site Retention** | AWS S3 `SSE-S3` AES-256 (`14d` Lifecycle Expiration) | Authenticated exclusively via EC2 **IAM Instance Profile** (zero static AWS keys on host); balances immediate 3-day local rollbacks with bounded 14-day cloud cost. |

## 2. Disaster Recovery & Restore Drill Flow

```mermaid
flowchart TD
  Cron["Daily Cron 02:00 UTC (scripts/backup.sh)"] --> Dump["pg_dump -Fc + tar -czf /app/uploads"]
  Dump --> Bundle["Create <snapshotId>.tar.gz + sha256sum + manifest.json"]
  Bundle --> Local["Store in /var/backups/devnotes (Auto-prune > 3d)"]
  Bundle -->|"IAM Instance Profile (Zero Static Keys)"| S3["Upload to S3 (SSE-S3 AES-256, 14d Lifecycle)"]
  S3 -->|"scripts/restore-drill.sh --verify-checksum"| Pull["Download Snapshot + Checksum"]
  Pull --> Hash{"SHA-256 Matches?"}
  Hash -->|Yes| IsoDB["Restore into Isolated postgres:17-alpine + /tmp Dir"]
  Hash -->|No| Abort["Abort & Alert Operator"]
  IsoDB --> Compare["Compare Live vs Restored Row Counts & Attachment SHA-256"]
  Compare --> Cleanup["Remove Temp Container + Anonymous Volumes (docker rm -fv) & /tmp Dir"]
```

## 3. Verified Live Restore Drill Output (AWS Production)

Executed cleanly against the live EC2 production instance and `devnotes-backups-ebe8bd32` S3 bucket:

```text
[1/5] Running pg_dump -Fc for database 'devnotes'...
[2/5] Archiving persistent /app/uploads volume...
[3/5] Packaging compressed backup bundle (2026-12-13T1840Z.tar.gz)...
[4/5] Uploading snapshot 2026-12-13T1840Z to s3://devnotes-backups-ebe8bd32/snapshots/2026-12-13T1840Z/ (SSE-S3 AES256)...
[5/5] Pruning local backup archives older than 3 days...
Backup complete: snapshot=2026-12-13T1840Z dbDumpBytes=13182 uploadsBytes=249 sha256=e9b18a3a8290ade81ed53fdf882891e5b35f7aa196d7859cbd4d96f6dc898a16
---
=== DevNotes Isolated Restore Drill ===
Snapshot ID : 2026-12-13T1840Z
Source S3   : s3://devnotes-backups-ebe8bd32/snapshots/2026-12-13T1840Z/
Work Dir    : /tmp/devnotes-restore-drill-sClAGV
[1/6] Downloading snapshot archive and checksum from S3...
[2/6] Verifying SHA-256 digest...
2026-12-13T1840Z.tar.gz: OK
[3/6] Extracting PostgreSQL dump and /app/uploads archive...
[4/6] Starting isolated PostgreSQL 17 restore container (devnotes-restore-drill-pg-13383)...
[5/6] Comparing restored table row counts against live PostgreSQL...
Live counts     : attachments=1 notes=5 users=1
Restored counts : attachments=1 notes=5 users=1
[6/6] Verifying restored upload file SHA-256 hashes...
Restored files verified: 1
Restore drill PASSED and temporary resources cleaned up.
```
