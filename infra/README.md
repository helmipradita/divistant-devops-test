# Infrastructure as Code (`Terraform` + `Ansible`)

Reproducible AWS provisioning and Ubuntu 24.04 LTS host configuration for **DevNotes**.

## Directory Structure

| Path | Purpose |
|---|---|
| [`terraform/providers.tf`](terraform/providers.tf) | Terraform `>=1.6` + AWS provider (`~> 5.80`) reading credentials from `AWS_PROFILE` / env |
| [`terraform/vpc.tf`](terraform/vpc.tf) | Dedicated VPC, public subnet, Internet Gateway, and public route table |
| [`terraform/sg.tf`](terraform/sg.tf) | Security Group restricting inbound traffic to TCP `22`, `80`, and `443` |
| [`terraform/s3.tf`](terraform/s3.tf) | Private S3 backup bucket (`SSE-S3` AES-256, public access blocked, 14-day Lifecycle expiration) |
| [`terraform/iam.tf`](terraform/iam.tf) | EC2 IAM Role + Instance Profile granting least-privilege S3 bucket access (zero static keys) |
| [`terraform/compute.tf`](terraform/compute.tf) | Ubuntu 24.04 LTS EC2 (`c7i-flex.large`, 50 GB encrypted `gp3`, IMDSv2 required, Elastic IP) |
| [`terraform/budget.tf`](terraform/budget.tf) | Monthly AWS Budgets threshold alerts (`25%`, `50%`, `75%` of `$100` limit) |
| [`ansible/playbook.yml`](ansible/playbook.yml) | Idempotent host bootstrap across `security`, `docker`, `nginx_tls`, and `backup_cron` roles |

```mermaid
flowchart LR
  TF["Terraform (VPC, SG, S3, IAM, EC2, EIP, Budgets)"] -->|"Public Elastic IP"| CF["Cloudflare DNS Only (A Records)"]
  CF --> ANS["Ansible Playbook (security, docker, nginx_tls, backup_cron)"]
  ANS -->|"deploy user + Docker + 02:00 UTC Cron"| HOST["Hardened Ubuntu 24.04 EC2 Host"]
```

## Quick Usage

```bash
# 1. Terraform provisioning
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars
# Export session credentials (supports both static profiles and `aws login`)
eval "$(aws configure export-credentials --profile <your-aws-profile> --format env)"
terraform init
terraform plan
terraform apply

# 2. Ansible host configuration (run twice to verify idempotency)
cd ../ansible
cp inventory.ini.example inventory.ini
ansible-playbook playbook.yml
ansible-playbook playbook.yml

# 3. Tear down AWS resources cleanly when finished
cd ../terraform
eval "$(aws configure export-credentials --profile <your-aws-profile> --format env)"
terraform destroy
```
