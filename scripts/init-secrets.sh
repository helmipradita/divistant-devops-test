#!/usr/bin/env bash
set -euo pipefail

SECRETS_DIR="${SECRETS_DIR:-./.secrets}"
AUTO_MODE="false"
FORCE_MODE="false"
PRINT_ONCE="false"

usage() {
  cat <<'EOF'
Usage: scripts/init-secrets.sh [--dir <path>] [--auto] [--force] [--print-once]

Idempotently create file-based Docker secret files with restrictive permissions.
Zero default credentials are embedded; values are generated via OpenSSL CSPRNG
in --auto mode or prompted interactively without terminal echo.

Options:
  --dir <path>   Target directory (default: $SECRETS_DIR or ./.secrets)
  --auto         Generate random credentials automatically via openssl rand
  --force        Overwrite existing secret files
  --print-once   Print generated usernames/passwords once to stdout (for initial setup)
  -h, --help     Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir)
      SECRETS_DIR="$2"
      shift 2
      ;;
    --auto)
      AUTO_MODE="true"
      shift
      ;;
    --force)
      FORCE_MODE="true"
      shift
      ;;
    --print-once)
      PRINT_ONCE="true"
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

mkdir -p "$SECRETS_DIR"
chmod 0700 "$SECRETS_DIR"

prompt_or_generate() {
  local name="$1"
  local kind="$2"
  local value=""

  if [[ "$AUTO_MODE" == "true" ]]; then
    case "$kind" in
      user)
        value="ops_$(openssl rand -hex 3)"
        ;;
      pg_user)
        value="devnotes_$(openssl rand -hex 3)"
        ;;
      jwt)
        value="$(openssl rand -hex 32)"
        ;;
      *)
        value="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9!@#%_-' | head -c 24)"
        ;;
    esac
  else
    if [[ "$kind" == "user" || "$kind" == "pg_user" ]]; then
      read -r -p "Enter value for ${name}: " value
    else
      read -r -s -p "Enter secret for ${name} (leave empty to auto-generate): " value
      echo ""
      if [[ -z "$value" ]]; then
        if [[ "$kind" == "jwt" ]]; then
          value="$(openssl rand -hex 32)"
        else
          value="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9!@#%_-' | head -c 24)"
        fi
      fi
    fi
  fi

  if [[ -z "$value" ]]; then
    echo "Error: value for ${name} cannot be empty" >&2
    exit 1
  fi

  printf '%s' "$value"
}

write_secret() {
  local name="$1"
  local kind="$2"
  local owner="$3"
  local mode="$4"
  local target="${SECRETS_DIR}/${name}"

  if [[ -f "$target" && "$FORCE_MODE" != "true" ]]; then
    echo "[keep] ${target} already exists"
    return
  fi

  local val
  val="$(prompt_or_generate "$name" "$kind")"
  umask 077
  printf '%s' "$val" > "$target"

  if [[ "$(id -u)" -eq 0 ]]; then
    if [[ -n "$owner" ]]; then
      chown "$owner" "$target"
    fi
    chmod "$mode" "$target"
  else
    # Parent directory is 0700; 0644 allows non-root container UIDs to read bind-mounted secrets locally.
    chmod 0644 "$target"
  fi

  if [[ "$PRINT_ONCE" == "true" ]]; then
    echo "[created] ${name}=${val}"
  else
    echo "[created] ${target}"
  fi
}

write_secret "app_admin_user"         "user"    "1001:1001" "0600"
write_secret "app_admin_password"     "pass"    "1001:1001" "0600"
write_secret "jwt_secret"             "jwt"     "1001:1001" "0600"
write_secret "postgres_user"          "pg_user" ""          "0644"
write_secret "postgres_password"      "pass"    ""          "0644"
write_secret "grafana_admin_user"     "user"    "472:472"   "0600"
write_secret "grafana_admin_password" "pass"    "472:472"   "0600"

echo "Secrets ready in ${SECRETS_DIR} (dir mode 0700)."
