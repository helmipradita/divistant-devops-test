output "vpc_id" {
  description = "Dedicated VPC ID"
  value       = aws_vpc.main.id
}

output "security_group_id" {
  description = "EC2 web security group ID"
  value       = aws_security_group.web.id
}

output "instance_id" {
  description = "EC2 instance ID"
  value       = aws_instance.app.id
}

output "public_ip" {
  description = "Allocated Elastic IP address"
  value       = aws_eip.app.public_ip
}

output "s3_backup_bucket" {
  description = "Private S3 bucket name for automated backups"
  value       = aws_s3_bucket.backups.bucket
}

output "iam_instance_profile_name" {
  description = "IAM Instance Profile attached to EC2"
  value       = aws_iam_instance_profile.ec2_profile.name
}
