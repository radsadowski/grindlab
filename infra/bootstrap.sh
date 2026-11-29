#!/usr/bin/env bash
# One-time, explicitly approved bootstrap for Terraform's remote state only.
# This script does not provision Grindlab application/provider resources.
set -euo pipefail

if [[ "${1:-}" != "--apply" ]]; then
  cat <<'HELP'
Usage: ./bootstrap.sh --apply

Required environment:
  TF_STATE_BUCKET     Globally unique state bucket already approved by you.
  AWS_REGION          Optional; defaults to eu-central-1.
  NEON_API_KEY        Required only to create a SecureString SSM parameter.

Optional environment:
  STATE_LOCK_TABLE    Optional; defaults to grindlab-terraform-lock.

The following must be configured with your own non-secret account details:
  aws_account / CLI profile, region/table/bucket selection, and Neon org id.
No install, deployment or provider-resource lifecycle is triggered by this helper.
HELP
  exit 64
fi

: "${TF_STATE_BUCKET:?Set TF_STATE_BUCKET to a globally unique, owner-approved bucket}"
: "${NEON_API_KEY:?Set NEON_API_KEY to the Neon credential you want to store in SSM}"

REGION="${AWS_REGION:-eu-central-1}"
LOCK_TABLE="${STATE_LOCK_TABLE:-grindlab-terraform-lock}"

printf 'Prepared Grindlab state bootstrap for bucket %s in %s\n' "$TF_STATE_BUCKET" "$REGION"

if aws s3api head-bucket --bucket "$TF_STATE_BUCKET" --region "$REGION" 2>/dev/null; then
  printf 'State bucket already exists. Leave it unchanged and use terraform init for remote state.\n'
else
  aws s3api create-bucket \
    --bucket "$TF_STATE_BUCKET" \
    --region "$REGION" \
    --create-bucket-configuration LocationConstraint="$REGION"
fi

aws s3api put-bucket-versioning \
  --bucket "$TF_STATE_BUCKET" \
  --region "$REGION" \
  --versioning-configuration Status=Enabled

aws s3api put-public-access-block \
  --bucket "$TF_STATE_BUCKET" \
  --region "$REGION" \
  --public-access-block-configuration \
  'BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true'

aws s3api put-bucket-encryption \
  --bucket "$TF_STATE_BUCKET" \
  --region "$REGION" \
  --server-side-encryption-configuration '{
    "Rules": [{
      "ApplyServerSideEncryptionByDefault": {
        "SSEAlgorithm": "aws:kms"
      },
      "BucketKeyEnabled": true
    }]
  }'

aws s3api put-bucket-tagging \
  --bucket "$TF_STATE_BUCKET" \
  --region "$REGION" \
  --tagging 'TagSet=[{Key=Project,Value=grindlab}]'

if aws dynamodb describe-table --table-name "$LOCK_TABLE" --region "$REGION" >/dev/null 2>&1; then
  printf 'State lock table already exists. Leave it unchanged.\n'
else
  aws dynamodb create-table \
    --table-name "$LOCK_TABLE" \
    --region "$REGION" \
    --attribute-definitions AttributeName=LockID,AttributeType=S \
    --key-schema AttributeName=LockID,KeyType=HASH \
    --billing-mode PAY_PER_REQUEST

  aws dynamodb update-time-to-live \
    --table-name "$LOCK_TABLE" \
    --region "$REGION" \
    --time-to-live-specification 'Enabled=true'
fi

aws ssm put-parameter \
  --name "/grindlab/production/neon-api-key" \
  --type SecureString \
  --description "Neon credential placeholder for Grindlab production" \
  --value "$NEON_API_KEY" \
  --no-overwrite \
  --region "$REGION" >/dev/null

printf '\nNext, review infrastructure without applying it:\n'
printf '  terraform init -backend-config="bucket=%s" -backend-config="region=%s" -backend-config="dynamodb_table=%s"\n' "$TF_STATE_BUCKET" "$REGION" "$LOCK_TABLE"
printf '  terraform validate\n  terraform plan\n'
