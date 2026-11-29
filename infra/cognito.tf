provider "aws" {
  alias  = "us_east_1"
  region = var.aws_region_us_east_1
}

resource "aws_cognito_user_pool" "main" {
  name           = "grindlab-users"
  user_pool_tier = "ESSENTIALS"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  sign_in_policy {
    # Managed Login + email OTP is the MVP login flow. A later provider-specific
    # review may add a second factor without changing tenant identity mapping.
    allowed_first_auth_factors = ["EMAIL_OTP"]
  }

  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Your GrindLab verification code"
    email_message        = "Your GrindLab verification code is {####}"
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }
}

resource "aws_cognito_user_pool_domain" "main" {
  domain                = var.cognito_domain
  user_pool_id          = aws_cognito_user_pool.main.id
  certificate_arn       = aws_acm_certificate_validation.api.certificate_arn
  managed_login_version = 2
}

resource "aws_cognito_user_pool_client" "web" {
  name            = "grindlab-web"
  user_pool_id    = aws_cognito_user_pool.main.id
  generate_secret = false

  allowed_oauth_flows                  = ["code"]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  callback_urls                        = local.callback_urls
  logout_urls                          = concat(["https://${var.app_domain}/logout"], ["http://localhost:5173/logout"])

  supported_identity_providers = ["COGNITO"]
  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
  ]

  access_token_validity  = 1
  id_token_validity      = 1
  refresh_token_validity = 30

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  prevent_user_existence_errors = "ENABLED"
}
