variable "aws_region" {
  description = "EU AWS region for GrindLab resources"
  type        = string
  default     = "eu-central-1"
}

variable "aws_region_us_east_1" {
  description = "CloudFront certification region; ACM requires us-east-1"
  type        = string
  default     = "us-east-1"
}

variable "api_domain" {
  description = "HTTPS API hostname"
  type        = string
  default     = "api.grindlab.pro"
}

variable "app_domain" {
  description = "Customer-facing application hostname"
  type        = string
  default     = "grindlab.pro"
}

variable "cognito_domain" {
  description = "Customer Managed Login hostname"
  type        = string
  default     = "login.grindlab.pro"
}

variable "development_callback_urls" {
  description = "Local-development provider OAuth callback URLs, never production URLs"
  type        = list(string)
  default     = ["http://localhost:5173/oauth/callback"]
}

variable "development_spa_callback_urls" {
  description = "Local Cognito Managed Login callbacks for the SPA"
  type        = list(string)
  default     = ["http://localhost:5173/auth/callback"]
}

variable "development_spa_logout_urls" {
  description = "Local Cognito logout destinations for the SPA"
  type        = list(string)
  default     = ["http://localhost:5173/login"]
}

variable "terraform_state_bucket" {
  description = "Globally unique versioned/encrypted state bucket created by bootstrap.sh"
  type        = string

  validation {
    condition     = length(var.terraform_state_bucket) > 0 && var.terraform_state_bucket != "REPLACE_WITH_GLOBALLY_UNIQUE_BUCKET_NAME"
    error_message = "Set terraform_state_bucket to the unique bucket created by bootstrap.sh."
  }
}

variable "neon_api_key" {
  description = "Neon API key; inject with TF_VAR_neon_api_key or CI secrets"
  type        = string
  sensitive   = true
  default     = "REPLACE_WITH_TF_VAR_neon_api_key"

  validation {
    condition     = var.neon_api_key != "REPLACE_WITH_TF_VAR_neon_api_key"
    error_message = "Provide Neon credentials through a secret-injection mechanism, never source code."
  }
}

variable "neon_org_id" {
  description = "Neon organization identifier for the isolated GrindLab project"
  type        = string
  default     = "REPLACE_WITH_NEON_ORG_ID"

  validation {
    condition     = var.neon_org_id != "REPLACE_WITH_NEON_ORG_ID"
    error_message = "Set neon_org_id to your Neon organization's identifier."
  }
}

variable "neon_region_id" {
  description = "Neon deployment region"
  type        = string
  default     = "aws-eu-central-1"
}
