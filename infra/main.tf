terraform {
  required_version = ">= 1.10.0"

  # Supply bucket and DynamoDB table through bootstrap.sh and terraform init
  # -backend-config. No account-specific state location is hardcoded here.
  backend "s3" {
    key            = "grindlab/terraform.tfstate"
    encrypt        = true
    dynamodb_table = "grindlab-terraform-lock"
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    neon = {
      source  = "neondatabase/neon"
      version = "0.19.0-beta.4"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

provider "neon" {
  api_key = var.neon_api_key
}

locals {
  function_name = "grindlab-api"
  region        = var.aws_region
  callback_urls = concat(["https://${var.api_domain}/oauth/callback"], var.development_callback_urls)

  spa_callback_urls = concat(["https://${var.app_domain}/auth/callback"], var.development_spa_callback_urls)
  spa_logout_urls   = concat(["https://${var.app_domain}/login"], var.development_spa_logout_urls)
}

resource "aws_acm_certificate" "api" {
  provider                  = aws.us_east_1
  domain_name               = var.api_domain
  subject_alternative_names = [var.app_domain, var.cognito_domain]
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "api" {
  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.api.arn

  timeouts {
    create = "30m"
  }
}
