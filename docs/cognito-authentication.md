# Cognito Authentication — Manual Setup and Verification

Status: implemented in `49a97c7 feat: add Cognito browser authentication`.

This runbook covers:

1. Automated verification.
2. Public web configuration.
3. Local end-to-end authentication.
4. Production Terraform/API/web provisioning.
5. Cognito console configuration.
6. End-to-end and trial-expiry checks.
7. Troubleshooting and known deployment gaps.

No AWS deployment is assumed. Several production steps below are **not yet automated** and are called out explicitly.

---

## 1. Automated verification

Run from the repository root:

```bash
make test
```

This runs:

- All Go tests with the race detector.
- Shared client tests.
- Web tests, including PKCE, callback, bearer propagation, `401` handling, trial UI, and route protection.
- The production web build.

Also verify infrastructure:

```bash
cd infra
terraform fmt -check -recursive
terraform validate
cd ..
```

Focused identity tests:

```bash
cd server
go test -v ./internal/server/auth ./internal/service/account \
  ./internal/repository ./internal/server -parallel=1 -count=1
```

Useful tests:

| Test | Verifies |
|---|---|
| `TestValidCognitoTokenCreatesVerifiedSession` | Valid Cognito claims produce an athlete and trial |
| `TestCognitoRejectsInvalidTokens` | Signature, audience, issuer, expiry, missing expiry, malformed token |
| `TestUnverifiedEmailCannotStartTrial` | Email must be verified |
| `TestSameEmailCannotClaimAnotherCognitoSubject` | No second trial through an alias or subject change |
| `TestTrialExpiresExactlyAtCutoffAndReplayCannotRenew` | Exact seven-day cutoff and no renewal |
| `TestExpiredTrialIsDeniedByCoachingMiddleware` | Expired trial cannot reach coaching |
| `TestDistinctCognitoSubjectsKeepDistinctAthletes` | Tenant isolation |
| `TestAuthenticatedModeNeverUsesDefaultAthlete` | No personal-athlete fallback in authenticated mode |

---

## 2. Public web configuration

These values are public and safe in a browser build:

| Variable | Value |
|---|---|
| `VITE_COGNITO_DOMAIN` | `https://login.grindlab.pro` |
| `VITE_COGNITO_CLIENT_ID` | Terraform output `cognito_client_id` |
| `VITE_COGNITO_REDIRECT_URI` | Optional; defaults to `<browser-origin>/auth/callback` |
| `VITE_COGNITO_LOGOUT_URI` | Optional; defaults to `<browser-origin>/login` |

Do **not** put a Cognito client secret in the SPA. The app client is public and uses PKCE.

Build:

```bash
export VITE_COGNITO_DOMAIN='https://login.grindlab.pro'
export VITE_COGNITO_CLIENT_ID="$(cd infra && terraform output -raw cognito_client_id)"

npm run build --workspace @vcoach/web
```

The variables are compiled into the static bundle. Rebuild after changing them.

Without both Cognito variables, the web app deliberately uses the local development path with no authentication. The Go API must also be running in its development mode for that path.

---

## 3. Local end-to-end authentication

Normal `make dev` runs the API in development mode, which intentionally uses the single default athlete and ignores Cognito. To exercise the real login flow locally, run the API in production mode against a local database.

### 3.1 Get the public Cognito values

```bash
cd infra
terraform output -raw cognito_domain
terraform output -raw cognito_client_id
```

The Cognito app client must include:

```text
http://localhost:5173/auth/callback
http://localhost:5173/login
```

Terraform’s defaults include both. If the app client already exists, confirm these values in the AWS console or apply the Terraform changes.

### 3.2 Add ignored local environment values

Add the following to the repository’s gitignored `.env` file. Replace placeholders with real values. Do not commit this file.

```dotenv
ENVIRONMENT=production
DATABASE_URL=postgres://vcoach:vcoach@localhost:5432/vcoach?sslmode=disable
AWS_REGION=eu-central-1

COGNITO_USER_POOL_ID=REPLACE_WITH_REAL_POOL_ID
COGNITO_CLIENT_ID=REPLACE_WITH_REAL_PUBLIC_CLIENT_ID
COGNITO_DOMAIN=https://login.grindlab.pro

# Required by production validation even when Garmin is not being exercised.
GARMIN_CLIENT_ID=local-placeholder
GARMIN_CLIENT_SECRET=local-placeholder
GARMIN_OAUTH_REDIRECT_URL=https://grindlab.pro/oauth/callback
GARMIN_WEBHOOK_SECRET=local-development-secret-at-least-32-characters
OPENROUTER_DATA_POLICY=no_training

VITE_COGNITO_DOMAIN=https://login.grindlab.pro
VITE_COGNITO_CLIENT_ID=REPLACE_WITH_REAL_PUBLIC_CLIENT_ID
```

`scripts/dev.sh` exports `.env` to both the API and Vite. Vite exposes only the `VITE_` values.

Start:

```bash
make dev
```

Open `http://localhost:5173/`. The app should redirect to Managed Login, accept the email OTP, return to `/auth/callback`, and then open the dashboard.

Restore `.env` to normal development settings when finished. The API will reject startup if required production values are missing.

---

## 4. Production provisioning

### 4.1 Prerequisites

You need:

- An intentionally chosen AWS account/profile and region.
- Permission to create S3, DynamoDB, IAM, Lambda, API Gateway, CloudFront, ACM, Cognito and Neon resources.
- Existing DNS control for `grindlab.pro`.
- Neon organization ID and API key.
- Production credentials/configuration for LLM and any enabled provider integration.

Never commit `terraform.tfvars`, state files, API keys, client secrets, or `.env` files.

### 4.2 Bootstrap Terraform state

Review `infra/bootstrap.sh` before running it. It creates only the state bucket, lock table and an SSM parameter; it does not deploy the application.

```bash
export TF_STATE_BUCKET='<globally-unique-approved-bucket>'
export AWS_REGION='eu-central-1'
export AWS_PROFILE='<approved-profile>'
export NEON_API_KEY='<neon-api-key>'

./infra/bootstrap.sh --apply
```

The script does not pass the Neon key to Terraform. Provide it through a secret environment variable:

```bash
export TF_VAR_neon_api_key="$NEON_API_KEY"
export TF_VAR_neon_org_id='<neon-org-id>'
export TF_VAR_terraform_state_bucket="$TF_STATE_BUCKET"
```

### 4.3 Build the Lambda artifact before planning

Terraform archives `server/bootstrap`. Build it first:

```bash
cd server
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 \
  go build -trimpath -ldflags='-s -w' -o bootstrap ./cmd/server
cd ..
```

The binary and archive are gitignored. Rebuild after backend changes.

### 4.4 Inject the complete backend environment

**Current gap:** `infra/lambda.tf` injects only `ENVIRONMENT`, `COGNITO_DOMAIN`, `COGNITO_USER_POOL_ID`, and `COGNITO_CLIENT_ID`. The Go API will fail production startup without the remaining required values.

At minimum, the Lambda needs:

```text
DATABASE_URL
COGNITO_USER_POOL_ID
COGNITO_CLIENT_ID
COGNITO_DOMAIN=https://login.grindlab.pro
AWS_REGION (normally supplied by Lambda)
GARMIN_CLIENT_ID
GARMIN_CLIENT_SECRET
GARMIN_OAUTH_REDIRECT_URL=https://grindlab.pro/oauth/callback
GARMIN_WEBHOOK_SECRET (32+ characters)
OPENROUTER_DATA_POLICY=no_training or zero_retention
OPENROUTER_REGION=eu, us, global, or empty
```

Operationally, also configure:

```text
LLM_BASE_URL
LLM_API_KEY
LLM_MODEL
GARMIN_API_KEY
```

`DATABASE_URL` must come from Neon, including its password and required TLS parameters. Terraform outputs the Neon host, not the full credential-bearing connection string.

Choose one secret path before applying:

- Add SSM parameter resources/data sources and inject them into the Lambda environment.
- Configure a deployment system that writes secret environment variables.
- Add the values manually with `aws lambda update-function-configuration`.

The application does **not** currently load SSM parameter values automatically. Do not assume creating the SSM parameter is sufficient.

### 4.5 Review and apply Terraform

```bash
cd infra

terraform init \
  -backend-config="bucket=$TF_STATE_BUCKET" \
  -backend-config="region=$AWS_REGION" \
  -backend-config="dynamodb_table=grindlab-terraform-lock"

terraform fmt -check -recursive
terraform validate
terraform plan -out=tfplan
terraform apply tfplan
```

Review the plan before applying. This creates billable AWS and Neon resources.

Terraform registers these Cognito callback/logout URLs by default:

```text
https://grindlab.pro/auth/callback
http://localhost:5173/auth/callback
https://grindlab.pro/login
http://localhost:5173/login
```

Garmin/provider callbacks remain separate under `/oauth/callback`.

### 4.6 DNS

Terraform does not manage DNS records. Create them in the DNS provider or Route53.

Useful outputs:

```bash
cd infra
terraform output -raw web_cdn_domain
terraform output -raw api_cdn_domain
terraform output -raw cognito_custom_domain_alias
```

Required records:

- `grindlab.pro` → web CloudFront distribution. An apex domain needs an A/AAAA alias, not a CNAME.
- `api.grindlab.pro` → `api_cdn_domain`.
- `login.grindlab.pro` → `cognito_custom_domain_alias`.
- ACM DNS validation records for the certificate.

Wait for ACM validation and Cognito domain status to become active before testing sign-in.

### 4.7 Publish the web application

Build with the public Cognito values from section 2, then upload `web/dist`.

Find the web bucket:

```bash
WEB_BUCKET="$(aws s3api list-buckets \
  --query "Buckets[?starts_with(Name, 'grindlab-web-')].Name | [0]" \
  --output text)"
```

Upload and invalidate:

```bash
aws s3 sync web/dist "s3://$WEB_BUCKET" --delete

WEB_DISTRIBUTION_ID="$(aws cloudfront list-distributions \
  --query "DistributionList.Items[?Comment=='GrindLab responsive React application'].Id | [0]" \
  --output text)"

aws cloudfront create-invalidation \
  --distribution-id "$WEB_DISTRIBUTION_ID" \
  --paths '/*'
```

The repository has no automated production deploy for the Lambda or web assets; this is manual today.

### 4.8 Route `/api/*` from the web origin

**Current gap:** the web client calls relative `/api/...`, but the web CloudFront distribution currently sends everything to S3. Without an API behavior, production requests receive SPA HTML instead of API JSON.

Recommended fix: add a same-origin `/api/*` ordered cache behavior to the web CloudFront distribution:

- Origin: the API Gateway/API CloudFront origin.
- Allowed methods: `GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE`.
- Cache policy: `CachingDisabled`.
- Origin request policy: forward `Authorization`, query strings and body (`AllViewerExceptHostHeader` is suitable).
- Viewer protocol: HTTPS only.
- Preserve streaming behavior for `POST /api/chat-sessions/{id}/messages`.

Also consider routing `/healthz` if the health check is expected through the app domain.

Alternative: change the shared client to an explicit API base URL and use the API Gateway CORS configuration. The current shared client does not support that configuration, so it would require a code change. The current API CORS `allow_methods` list also omits `PUT`, although profile and climbing updates use it; add `PUT` before relying on cross-origin API calls.

Until `/api/*` is routed, authentication can complete but the dashboard will not load production data.

### 4.9 Optional console-only Cognito checklist

If managing Cognito outside Terraform, verify:

- User pool uses email as username and auto-verifies email.
- Managed Login is enabled with email OTP.
- App client is public (`generate_secret = false`).
- OAuth flow is `code` only.
- PKCE works with a public app client.
- Scopes: `openid email profile`.
- Callback URLs include the exact production and localhost `/auth/callback` URLs.
- Logout URLs include the exact production and localhost `/login` URLs.
- Custom domain is active and HTTPS.
- API Gateway JWT authorizer uses the same pool/client and validates the ID token audience.

---

## 5. Manual end-to-end acceptance

Use a private browser window and an isolated test account.

1. Open `https://grindlab.pro/`.
2. Confirm the browser redirects to Managed Login.
3. Confirm the authorize URL contains:
   - `response_type=code`
   - `code_challenge_method=S256`
   - `state`
   - `nonce`
   - no token in the URL.
4. Request the email OTP and complete sign-in.
5. Confirm the callback contains a short-lived `code` and `state`.
6. Confirm the app opens the originally requested page.
7. In DevTools → Network, confirm `/api/auth/session` and data requests send `Authorization: Bearer ...`.
8. Confirm the session response contains only:
   - `athleteId`
   - `entitlement`
   - `locale`
   - `trialEndsAt`
9. Confirm no Cognito subject or email appears in the session response.
10. In DevTools → Application:
    - sessionStorage contains only the refresh token.
    - localStorage contains no auth tokens.
11. Reload the page and confirm the session restores.
12. Sign out and confirm the refresh token is removed and the app returns to `/login`.

Unauthenticated check:

```bash
curl -i https://grindlab.pro/api/goals
```

Expected: HTTP `401`, with JSON. If HTML is returned, CloudFront `/api/*` routing is missing.

Token checks in the browser are security-sensitive. Never paste an ID or refresh token into tickets, logs, screenshots, or terminal history.

---

## 6. Trial and uniqueness checks

Use a disposable database or test account.

### 6.1 Record the original trial

```bash
psql "$DATABASE_URL" -c "
SELECT athlete_id, normalized_email, trial_started_at, trial_ends_at, entitlement
FROM accounts
WHERE normalized_email = 'YOUR_TEST_EMAIL';
"
```

Expected duration: `trial_ends_at - trial_started_at = 7 days`.

### 6.2 Simulate expiry

```bash
psql "$DATABASE_URL" -c "
UPDATE accounts
SET trial_started_at = now() - interval '7 days',
    trial_ends_at = now()
WHERE normalized_email = 'YOUR_TEST_EMAIL';
"
```

Then:

- Reload the app.
- `/api/auth/session` should report `expired`.
- The UI should show “Coaching is paused.”
- `/api/goals`, `/api/plans`, `/api/profile`, chat and other protected endpoints should return conflict/denied responses.
- Signing in again must not extend the trial.

Restore the original timestamps after testing:

```bash
psql "$DATABASE_URL" -c "
UPDATE accounts
SET trial_started_at = 'ORIGINAL_START',
    trial_ends_at = 'ORIGINAL_END'
WHERE normalized_email = 'YOUR_TEST_EMAIL';
"
```

Never run this against a real customer database.

### 6.3 Verify one trial per verified email

```bash
psql "$DATABASE_URL" -c "
SELECT normalized_email, count(*)
FROM accounts
GROUP BY normalized_email
HAVING count(*) > 1;
"
```

Expected: zero rows.

Cross-subject alias attempts are covered by the automated repository/service tests.

---

## 7. Troubleshooting

| Symptom | Check |
|---|---|
| Redirect returns `redirect_mismatch` | Callback URL must exactly match Cognito, including scheme, host, path and no trailing slash. Re-apply Terraform. |
| “Sign-in response is invalid or has expired” | Transaction was lost, older than 10 minutes, or the callback opened in another tab. Start sign-in again in the same tab. |
| Repeated login redirect loop | Confirm `VITE_COGNITO_DOMAIN`, client ID, sessionStorage availability and browser clock. |
| Callback works but every API is `401` | Confirm the SPA sends the **ID token**, the backend uses the same pool/client/region, and Lambda clocks are synchronized. |
| Token endpoint CORS failure | Use the Cognito custom HTTPS domain, confirm it is active, and disable blockers that intercept cross-origin requests. |
| Callback path returns 403/404 | CloudFront SPA fallback is missing or cached. Ensure 403/404 map to `/index.html`, then invalidate CloudFront. |
| `/api/...` returns HTML | Web CloudFront lacks the `/api/*` behavior described in 4.8. |
| App stays on “Checking your session…” | Inspect the token-endpoint request in Network; refresh may have failed or been blocked. |
| Protected routes return `409` | The server-evaluated trial is expired or the account is suspended. Billing/renewal is not implemented yet. |
| Sign-out returns 400 | The `/login` logout URL is not registered on the Cognito app client. |
| Lambda exits during startup | One or more required production variables are missing or invalid; inspect CloudWatch Logs. |
| Chat returns JSON instead of streaming | Verify the `/api/*` route preserves SSE and does not buffer responses. |
| Web still serves an old bundle | Run the CloudFront invalidation and confirm the build used the intended `VITE_` values. |

---

## 8. Security notes

- No Cognito client secret is shipped to the browser.
- ID and access tokens are not persisted; only the refresh token is stored in `sessionStorage`.
- Closing the tab normally requires a new interactive sign-in.
- Tokens are never written to application logs.
- The backend remains the authority for identity and entitlement; the UI does not decide trial validity.
- Rotate any credential that has been committed or pasted into logs.
- `.env.example` currently appears to contain a live-looking LLM API key. It was left untouched by the authentication change and should be rotated and replaced with a placeholder.

---

## 9. Known gaps before calling this production-ready

1. Lambda environment injection is incomplete in `infra/lambda.tf`.
2. The web CloudFront distribution does not yet route `/api/*`.
3. No automated Lambda/web deployment pipeline is committed.
4. DNS/ACM validation records are not provisioned in Terraform.
5. Development-mode API intentionally bypasses Cognito; local real-auth testing requires production-mode API settings.
6. API Gateway CORS currently omits `PUT`; same-origin CloudFront routing avoids this, while a cross-origin API base URL requires fixing it.
7. The web CloudFront CSP allows connections only to the configured Cognito domain. If the public `VITE_COGNITO_DOMAIN` differs from Terraform’s `cognito_domain`, update the CSP too.
8. Stripe checkout, subscription webhooks, grace periods and renewal are not implemented.
9. English/Polish application localization is not implemented yet.
