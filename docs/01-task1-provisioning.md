# Task 1 — Provisioning Linux Server (`AWS` + `Terraform` + `Ansible`)

Reproducible cloud infrastructure and host hardening runbook for **DevNotes** in AWS `ap-southeast-2` (Sydney).

## 1. Platform & Tooling Decisions

| Choice | Rationale | Trade-off Considered |
|---|---|---|
| **AWS EC2 (`ap-southeast-2`, Ubuntu 24.04 LTS)** | Closest major AWS region to Indonesia with mature IAM Instance Profiles, EBS `gp3`, S3 lifecycle rules, and Budgets guardrails. | Requires explicit Security Group + Budget management compared to flat-rate VPS providers. |
| **`c7i-flex.large` (2 vCPU / 4 GiB RAM) + 50 GB `gp3` + 2 GB swap** | Comfortably hosts the full 13-container stack (PostgreSQL 17, NestJS API, Nginx, Prometheus, cAdvisor, Loki, Alloy, Grafana) without OOM thrashing. | Higher hourly rate than `t3.micro`/`t3.small`, which would fail under cAdvisor + Loki + TS build load. |
| **Terraform + Ansible Split** | **Terraform** declaratively provisions immutable AWS cloud primitives (VPC, SG, S3, IAM, EC2, EIP, Budgets); **Ansible** idempotently hardens and configures OS state inside Ubuntu. | Two tools instead of pure cloud-init userdata, yielding cleaner drift detection and repeatable re-runs. |
| **Cloudflare `DNS Only` (`proxied: false`)** | Enables direct TCP termination at Nginx on EC2 and deterministic Certbot HTTP-01 webroot challenges without proxy certificate mismatch. | Origin Elastic IP is directly reachable on ports `80`/`443`, mitigated via UFW + Fail2ban + Security Group allowlist. |

## 2. Infrastructure & Network Architecture

```mermaid
flowchart LR
  User["Operator Browser"] -->|"DNS Only A Record"| CF["Cloudflare DNS (helmipradita.dev)"]
  CF -->|"TCP 80/443"| EIP["AWS Elastic IP"]
  EIP --> IGW["Internet Gateway"]
  IGW --> SG["Security Group (22, 80, 443)"]
  SG --> EC2["EC2 Ubuntu 24.04 LTS (50 GB gp3)"]
  EC2 -->|"IAM Instance Profile (Zero Static Keys)"| S3["Private S3 Bucket (AES-256, 14d Lifecycle)"]
  EC2 -.->|"Billing Metrics"| Budget["AWS Budgets ($25 / $50 / $75 Alerts)"]
```

## 3. Reproducible Provisioning Workflow

1. **Terraform Infrastructure Provisioning:**
   - Source files: [`infra/terraform/vpc.tf`](../infra/terraform/vpc.tf), [`sg.tf`](../infra/terraform/sg.tf), [`s3.tf`](../infra/terraform/s3.tf), [`iam.tf`](../infra/terraform/iam.tf), [`compute.tf`](../infra/terraform/compute.tf), [`budget.tf`](../infra/terraform/budget.tf).
   - Non-secret template: [`infra/terraform/terraform.tfvars.example`](../infra/terraform/terraform.tfvars.example).
   ```bash
   cd infra/terraform
   cp terraform.tfvars.example terraform.tfvars
   eval "$(aws configure export-credentials --profile <your-aws-profile> --format env)"
   terraform init
   terraform plan -out=tfplan
   terraform apply tfplan
   ```
2. **Cloudflare DNS (`DNS Only`):**
   - Point `divistant.helmipradita.dev` and `divistant-grafana.helmipradita.dev` (`A` records, `proxied: false`) at `terraform output -raw public_ip`.
3. **Idempotent Ansible Hardening & Bootstrap:**
   - Playbook: [`infra/ansible/playbook.yml`](../infra/ansible/playbook.yml) (`security`, `docker`, `nginx_tls`, `backup_cron`).
   - Hardening enforced: non-root `deploy` user, SSH key-only + root login disabled (`01-devnotes-hardening.conf`), UFW (`22`, `80`, `443`), Fail2ban `sshd` jail, 2 GB swap (`vm.swappiness=10`), Docker CE + Compose v2 (`json-file` log rotation), AWS CLI v2, and daily `02:00 UTC` backup cron.
   ```bash
   cd ../ansible
   cp inventory.ini.example inventory.ini
   ansible-playbook -i inventory.ini playbook.yml
   # Second run confirms idempotency (changed=0, failed=0)
   ansible-playbook -i inventory.ini playbook.yml
   ```
4. **Teardown / Cost Safety:**
   ```bash
   cd infra/terraform
   eval "$(aws configure export-credentials --profile <your-aws-profile> --format env)"
   terraform destroy
   ```
