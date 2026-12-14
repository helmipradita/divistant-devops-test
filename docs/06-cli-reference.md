# CLI & Operations Reference Handbook

Consolidated command reference for operating, auditing, backing up, and troubleshooting **DevNotes**.

## 1. AWS & Terraform (`ap-southeast-2`)

```bash
# Authenticate AWS CLI v2 session and verify account
aws login --profile <your-aws-profile> --region ap-southeast-2
aws sts get-caller-identity --profile <your-aws-profile>

# Export session credentials for Terraform and execute workflow
cd infra/terraform
eval "$(aws configure export-credentials --profile <your-aws-profile> --format env)"
terraform fmt -check
terraform init
terraform validate
terraform plan -out=tfplan
terraform apply tfplan

# Tear down all provisioned AWS resources when finished
terraform destroy
```

## 2. Ansible Host Configuration

```bash
cd infra/ansible
ansible-playbook -i inventory.ini playbook.yml
# Re-run to verify idempotency (changed=0, failed=0)
ansible-playbook -i inventory.ini playbook.yml
```

## 3. Secrets, TLS & Compose Stack

```bash
# SSH into EC2 as the non-root deploy operator (/opt/devnotes & .env 0640 are owned by deploy:deploy)
ssh -i ~/.ssh/<your-ed25519-key> deploy@<ec2-public-ip>

# Initialize /etc/devnotes/secrets/ (0700/0600) with zero hardcoded defaults
sudo /opt/devnotes/scripts/init-secrets.sh --dir /etc/devnotes/secrets --auto

# Start production Compose stack and bootstrap Let's Encrypt TLS
cd /opt/devnotes
docker compose up -d --build
./scripts/init-tls.sh

# Check service status, logs, and live smoke checks
docker compose ps
docker compose logs --tail 50 backend nginx
./scripts/smoke-test.sh --base-url https://divistant.helmipradita.dev --grafana-url https://divistant-grafana.helmipradita.dev
```

```bash
# Optional: run full production stack locally over HTTP (without TLS)
cp .env.example .env
# Set APP_DOMAIN=localhost, GRAFANA_DOMAIN=grafana.localhost, HTTP_PORT=8088, FORCE_HTTP=true, COOKIE_SECURE=false
./scripts/init-secrets.sh --dir ./.secrets --auto
docker compose up -d --build
```

## 4. Backup & Isolated Restore Drill

```bash
# Create compressed pg_dump + /app/uploads archive, upload to S3 (AES-256), prune >3d local
/opt/devnotes/scripts/backup.sh

# Inspect S3 snapshots via IAM Instance Profile
aws s3 ls s3://<s3-backup-bucket>/snapshots/ --recursive

# Run full isolated restore drill (S3 pull -> SHA-256 check -> temp PG17 restore -> row & hash verification -> cleanup)
/opt/devnotes/scripts/restore-drill.sh --verify-checksum
```

## 5. Observability & Loki LogQL Triage

```bash
# Verify Prometheus scrape targets internally
docker compose exec -T prometheus wget -qO- 'http://127.0.0.1:9090/api/v1/targets?state=active'

# Verify Nginx config syntax
docker compose exec -T nginx nginx -t
```

```logql
{service="devnotes-api"} |= "DRILL_500"
{service="devnotes-api"} | json | level="error"
{service="nginx"} | json | status >= 500
```

## 6. Backend, Frontend & Script Verification Gates

```bash
cd backend && npm run prisma:generate && npm run typecheck && npm run test && npm run build
cd ../frontend && npm run typecheck && npm run test && npm run build
cd .. && bash -n scripts/*.sh
```
