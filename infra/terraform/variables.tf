variable "project_name" {
  description = "Resource naming prefix"
  type        = string
  default     = "devnotes"
}

variable "aws_region" {
  description = "AWS deployment region"
  type        = string
  default     = "ap-southeast-2"
}

variable "availability_zone" {
  description = "Primary public subnet availability zone"
  type        = string
  default     = "ap-southeast-2a"
}

variable "vpc_cidr" {
  description = "CIDR block for dedicated VPC"
  type        = string
  default     = "10.42.0.0/16"
}

variable "public_subnet_cidr" {
  description = "CIDR block for public subnet"
  type        = string
  default     = "10.42.1.0/24"
}

variable "instance_type" {
  description = "EC2 instance type for production host"
  type        = string
  default     = "c7i-flex.large"
}

variable "root_volume_size_gb" {
  description = "EBS gp3 root volume size in GB"
  type        = number
  default     = 50
}

variable "ssh_public_key_path" {
  description = "Local path to the SSH public key for EC2 access"
  type        = string
  default     = "~/.ssh/id_ed25519_devnotes.pub"
}

variable "ssh_allowed_cidrs" {
  description = "Allowed CIDR ranges for SSH port 22"
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "budget_limit_usd" {
  description = "Monthly AWS Budgets threshold in USD"
  type        = string
  default     = "100"
}

variable "budget_alert_email" {
  description = "Notification email for AWS Budgets alerts (optional)"
  type        = string
  default     = ""
  sensitive   = true
}
