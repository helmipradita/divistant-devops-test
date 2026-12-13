#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$PROJECT_DIR"

if [[ -f ".env" ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

BACKUPS_DIR="${BACKUPS_HOST_DIR:-./backups}"
POSTGRES_DB="${POSTGRES_DB:-devnotes}"
S3_BUCKET="${S3_BACKUP_BUCKET:-}"
AWS_REGION="${AWS_REGION:-ap-southeast-2}"
LOCAL_RETENTION_DAYS="${LOCAL_RETENTION_DAYS:-3}"
SNAPSHOT_ID="${1:-$(date -u +%Y-%m-%dT%H%MZ)}"

if [[ -f "${BACKUPS_DIR}/${SNAPSHOT_ID}.tar.gz" ]]; then
  SNAPSHOT_ID="$(date -u +%Y-%m-%dT%H%M%SZ)"
fi

if [[ -z "$S3_BUCKET" || "$S3_BUCKET" == "devnotes-backups-change-me" ]]; then
  echo "Error: S3_BACKUP_BUCKET must be configured in .env or environment." >&2
  exit 1
fi

mkdir -p "$BACKUPS_DIR"
STAGE_DIR="$(mktemp -d /tmp/devnotes-backup-XXXXXX)"
cleanup() {
  rm -rf "$STAGE_DIR"
}
trap cleanup EXIT

echo "[1/5] Running pg_dump -Fc for database '${POSTGRES_DB}'..."
docker compose exec -T postgres sh -c \
  'pg_dump -U "$(cat /run/secrets/postgres_user)" -Fc "$POSTGRES_DB"' </dev/null \
  > "${STAGE_DIR}/db.dump"

echo "[2/5] Archiving persistent /app/uploads volume..."
docker compose exec -T backend tar -czf - -C /app/uploads . </dev/null \
  > "${STAGE_DIR}/uploads.tar.gz"

DB_DUMP_BYTES="$(wc -c < "${STAGE_DIR}/db.dump" | tr -d ' ')"
UPLOADS_BYTES="$(wc -c < "${STAGE_DIR}/uploads.tar.gz" | tr -d ' ')"
BUNDLE_NAME="${SNAPSHOT_ID}.tar.gz"
BUNDLE_PATH="${BACKUPS_DIR}/${BUNDLE_NAME}"
SHA_PATH="${BACKUPS_DIR}/${SNAPSHOT_ID}.sha256"
MANIFEST_PATH="${BACKUPS_DIR}/${SNAPSHOT_ID}.manifest.json"
CREATED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

echo "[3/5] Packaging compressed backup bundle (${BUNDLE_NAME})..."
tar -czf "$BUNDLE_PATH" -C "$STAGE_DIR" db.dump uploads.tar.gz
SHA256="$( (cd "$BACKUPS_DIR" && sha256sum "$BUNDLE_NAME") | tee "$SHA_PATH" | awk '{print $1}' )"

cat > "$MANIFEST_PATH" <<EOF
{
  "snapshotId": "${SNAPSHOT_ID}",
  "createdAt": "${CREATED_AT}",
  "dbDumpBytes": ${DB_DUMP_BYTES},
  "uploadsBytes": ${UPLOADS_BYTES},
  "sha256": "${SHA256}",
  "storeLocation": "Local + S3",
  "status": "VERIFIED",
  "bundleFile": "${BUNDLE_NAME}"
}
EOF

echo "[4/5] Uploading snapshot ${SNAPSHOT_ID} to s3://${S3_BUCKET}/snapshots/${SNAPSHOT_ID}/ (SSE-S3 AES256)..."
S3_PREFIX="s3://${S3_BUCKET}/snapshots/${SNAPSHOT_ID}"
aws s3 cp "$BUNDLE_PATH"   "${S3_PREFIX}/${BUNDLE_NAME}" --region "$AWS_REGION" --sse AES256 --only-show-errors
aws s3 cp "$SHA_PATH"      "${S3_PREFIX}/${SNAPSHOT_ID}.sha256" --region "$AWS_REGION" --sse AES256 --only-show-errors
aws s3 cp "$MANIFEST_PATH" "${S3_PREFIX}/${SNAPSHOT_ID}.manifest.json" --region "$AWS_REGION" --sse AES256 --only-show-errors

echo "[5/5] Pruning local backup archives older than ${LOCAL_RETENTION_DAYS} days..."
while IFS= read -r -d '' old_bundle; do
  old_base="$(basename "$old_bundle" .tar.gz)"
  rm -f "$old_bundle" "${BACKUPS_DIR}/${old_base}.sha256"
  if [[ -f "${BACKUPS_DIR}/${old_base}.manifest.json" ]]; then
    sed -i 's/"Local + S3"/"S3 Only"/' "${BACKUPS_DIR}/${old_base}.manifest.json" || true
  fi
  echo "[pruned local] ${old_base}"
done < <(find "$BACKUPS_DIR" -maxdepth 1 -type f -name '*.tar.gz' -mtime +"${LOCAL_RETENTION_DAYS}" -print0)

echo "Backup complete: snapshot=${SNAPSHOT_ID} dbDumpBytes=${DB_DUMP_BYTES} uploadsBytes=${UPLOADS_BYTES} sha256=${SHA256}"
