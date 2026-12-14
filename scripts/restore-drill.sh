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

SNAPSHOT_ID=""
VERIFY_CHECKSUM="true"

usage() {
  cat <<'EOF'
Usage: scripts/restore-drill.sh [--snapshot <snapshot-id>] [--verify-checksum]

Pull a DevNotes backup snapshot from AWS S3, verify SHA-256 integrity, restore
into an isolated temporary PostgreSQL 17 container and temporary uploads directory,
verify row counts and attachment hashes against production, and clean up.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --snapshot)
      SNAPSHOT_ID="$2"
      shift 2
      ;;
    --verify-checksum)
      VERIFY_CHECKSUM="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

S3_BUCKET="${S3_BACKUP_BUCKET:-}"
AWS_REGION="${AWS_REGION:-ap-southeast-2}"
POSTGRES_DB="${POSTGRES_DB:-devnotes}"

if [[ -z "$S3_BUCKET" || "$S3_BUCKET" == "devnotes-backups-change-me" ]]; then
  echo "Error: S3_BACKUP_BUCKET must be configured in .env or environment." >&2
  exit 1
fi

if [[ -z "$SNAPSHOT_ID" ]]; then
  SNAPSHOT_ID="$(aws s3 ls "s3://${S3_BUCKET}/snapshots/" --region "$AWS_REGION" \
    | awk '/PRE / {print $2}' | tr -d '/' | sort | tail -n 1)"
fi

if [[ -z "$SNAPSHOT_ID" ]]; then
  echo "Error: No snapshots found in s3://${S3_BUCKET}/snapshots/." >&2
  exit 1
fi

WORK_DIR="$(mktemp -d /tmp/devnotes-restore-drill-XXXXXX)"
DRILL_PG="devnotes-restore-drill-pg-$$"

cleanup() {
  docker rm -fv "$DRILL_PG" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

S3_PREFIX="s3://${S3_BUCKET}/snapshots/${SNAPSHOT_ID}"
BUNDLE_NAME="${SNAPSHOT_ID}.tar.gz"
SHA_NAME="${SNAPSHOT_ID}.sha256"

echo "=== DevNotes Isolated Restore Drill ==="
echo "Snapshot ID : ${SNAPSHOT_ID}"
echo "Source S3   : ${S3_PREFIX}/"
echo "Work Dir    : ${WORK_DIR}"

echo "[1/6] Downloading snapshot archive and checksum from S3..."
aws s3 cp "${S3_PREFIX}/${BUNDLE_NAME}" "${WORK_DIR}/${BUNDLE_NAME}" --region "$AWS_REGION" --only-show-errors
aws s3 cp "${S3_PREFIX}/${SHA_NAME}" "${WORK_DIR}/${SHA_NAME}" --region "$AWS_REGION" --only-show-errors

if [[ "$VERIFY_CHECKSUM" == "true" ]]; then
  echo "[2/6] Verifying SHA-256 digest..."
  (cd "$WORK_DIR" && sha256sum -c "$SHA_NAME")
fi

echo "[3/6] Extracting PostgreSQL dump and /app/uploads archive..."
tar -xzf "${WORK_DIR}/${BUNDLE_NAME}" -C "$WORK_DIR"
mkdir -p "${WORK_DIR}/uploads_restored"
tar -xzf "${WORK_DIR}/uploads.tar.gz" -C "${WORK_DIR}/uploads_restored"

echo "[4/6] Starting isolated PostgreSQL 17 restore container (${DRILL_PG})..."
DRILL_PASS="$(openssl rand -hex 16)"
docker run -d --name "$DRILL_PG" \
  -e POSTGRES_USER=drill \
  -e POSTGRES_PASSWORD="$DRILL_PASS" \
  -e POSTGRES_DB=restore_check \
  postgres:17-alpine >/dev/null

for _ in $(seq 1 40); do
  if docker exec "$DRILL_PG" pg_isready -h 127.0.0.1 -U drill -d restore_check >/dev/null 2>&1 \
    && docker exec "$DRILL_PG" psql -h 127.0.0.1 -U drill -d restore_check -c "SELECT 1;" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

docker exec -i "$DRILL_PG" pg_restore -h 127.0.0.1 -U drill -d restore_check --no-owner --no-acl < "${WORK_DIR}/db.dump"

echo "[5/6] Comparing restored table row counts against live PostgreSQL..."
LIVE_COUNTS="$(docker compose exec -T postgres sh -c \
  'psql -U "$(cat /run/secrets/postgres_user)" -d "$POSTGRES_DB" -t -A -c "SELECT '\''users='\'' || count(*) FROM users UNION ALL SELECT '\''notes='\'' || count(*) FROM notes UNION ALL SELECT '\''attachments='\'' || count(*) FROM attachments ORDER BY 1;"' </dev/null)"
RESTORED_COUNTS="$(docker exec "$DRILL_PG" psql -h 127.0.0.1 -U drill -d restore_check -t -A -c \
  "SELECT 'users=' || count(*) FROM users UNION ALL SELECT 'notes=' || count(*) FROM notes UNION ALL SELECT 'attachments=' || count(*) FROM attachments ORDER BY 1;")"

echo "Live counts     : $(echo "$LIVE_COUNTS" | tr '\n' ' ')"
echo "Restored counts : $(echo "$RESTORED_COUNTS" | tr '\n' ' ')"

if [[ "$LIVE_COUNTS" != "$RESTORED_COUNTS" ]]; then
  echo "ERROR: Restored row counts do not match live database!" >&2
  exit 1
fi

echo "[6/6] Verifying restored upload file SHA-256 hashes..."
FILE_ROWS="$(docker exec "$DRILL_PG" psql -h 127.0.0.1 -U drill -d restore_check -t -A -F '|' -c \
  'SELECT "storedName", sha256 FROM attachments;')"
VERIFIED_FILES=0
while IFS='|' read -r stored_name expected_sha; do
  [[ -z "$stored_name" ]] && continue
  restored_file="${WORK_DIR}/uploads_restored/${stored_name}"
  if [[ ! -f "$restored_file" ]]; then
    echo "ERROR: Missing restored upload file: ${stored_name}" >&2
    exit 1
  fi
  actual_sha="$(sha256sum "$restored_file" | awk '{print $1}')"
  if [[ "$actual_sha" != "$expected_sha" ]]; then
    echo "ERROR: Checksum mismatch for ${stored_name} (expected=${expected_sha}, actual=${actual_sha})" >&2
    exit 1
  fi
  VERIFIED_FILES=$((VERIFIED_FILES + 1))
done <<< "$FILE_ROWS"

echo "Restored files verified: ${VERIFIED_FILES}"
echo "Restore drill PASSED and temporary resources cleaned up."
