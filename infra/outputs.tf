output "api_endpoint" {
  description = "API Gateway's AWS-managed TLS endpoint"
  value       = aws_apigatewayv2_api.api.api_endpoint
}

output "api_cdn_domain" {
  description = "CloudFront hostname for the API's CNAME record"
  value       = aws_cloudfront_distribution.api.domain_name
}

output "web_cdn_domain" {
  description = "CloudFront hostname for the application CNAME record"
  value       = aws_cloudfront_distribution.web.domain_name
}

output "lambda_function_name" {
  description = "Go API Lambda deployment name"
  value       = aws_lambda_function.api.function_name
}

output "cognito_domain" {
  description = "Cognito Managed Login domain"
  value       = "https://${var.cognito_domain}"
}

output "cognito_custom_domain_alias" {
  description = "Cognito custom-domain CNAME target"
  value       = aws_cognito_user_pool_domain.main.cloudfront_distribution
}

output "cognito_user_pool_id" {
  description = "Cognito user pool used for email OTP identity"
  value       = aws_cognito_user_pool.main.id
}

output "cognito_client_id" {
  description = "Public OIDC client for authorization-code + PKCE"
  value       = aws_cognito_user_pool_client.web.id
}

output "neon_database_host" {
  description = "Hostname of the isolated GrindLab Neon project"
  value       = neon_project.grindlab.primary_compute.host
}
