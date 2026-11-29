package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProductionRequirements(t *testing.T) {

	tests := map[string]struct {
		name        string
		mutate      func(map[string]string)
		wantErrPart string
	}{
		"all production requirements are accepted": {
			mutate: func(env map[string]string) {},
		},
		"AWS region is required": {
			mutate: func(env map[string]string) {
				delete(env, "AWS_REGION")
			},
			wantErrPart: "AWS_REGION",
		},
		"Cognito user pool is required": {
			mutate: func(env map[string]string) {
				delete(env, "COGNITO_USER_POOL_ID")
			},
			wantErrPart: "COGNITO_USER_POOL_ID",
		},
		"Cognito client id is required": {
			mutate: func(env map[string]string) {
				delete(env, "COGNITO_CLIENT_ID")
			},
			wantErrPart: "COGNITO_CLIENT_ID",
		},
		"OAuth redirects must be HTTPS": {
			mutate: func(env map[string]string) {
				env["GARMIN_OAUTH_REDIRECT_URL"] = "http://login.grindlab.pro/oauth/callback"
			},
			wantErrPart: "GARMIN_OAUTH_REDIRECT_URL",
		},
		"callback secret must be strong": {
			mutate: func(env map[string]string) {
				env["GARMIN_WEBHOOK_SECRET"] = "short"
			},
			wantErrPart: "GARMIN_WEBHOOK_SECRET",
		},
		"region must be explicit and supported": {
			mutate: func(env map[string]string) {
				env["OPENROUTER_REGION"] = "moon"
			},
			wantErrPart: "OPENROUTER_REGION",
		},
		"provider policy must prohibit training": {
			mutate: func(env map[string]string) {
				env["OPENROUTER_DATA_POLICY"] = "retain_and_train"
			},
			wantErrPart: "OPENROUTER_DATA_POLICY",
		},
		"unknown environment fails": {
			mutate: func(env map[string]string) {
				env["ENVIRONMENT"] = "server"
			},
			wantErrPart: "ENVIRONMENT",
		},
	}

	for name, test := range tests {
		t.Run(name, func(t *testing.T) {
			r := require.New(t)
			env := productionEnv()
			test.mutate(env)
			setEnv(t, env)

			cfg, err := Load()

			if test.wantErrPart == "" {
				r.NoError(err)
				r.Equal("production", cfg.Environment)
				r.Equal("eu-central-1", cfg.AWSRegion)
				r.Equal("pool-id", cfg.CognitoUserPoolID)
				r.Equal("client-id", cfg.CognitoClientID)
				r.Equal("garmin-client", cfg.GarminClientID)
				r.Equal("no_training", cfg.OpenRouterDataPolicy)
				return
			}
			r.ErrorContains(err, test.wantErrPart)
		})
	}
}

func productionEnv() map[string]string {
	return map[string]string{
		"ENVIRONMENT":               "production",
		"DATABASE_URL":              "postgres://localhost/grindlab",
		"AWS_REGION":                "eu-central-1",
		"COGNITO_USER_POOL_ID":      "pool-id",
		"COGNITO_CLIENT_ID":         "client-id",
		"COGNITO_DOMAIN":            "https://login.grindlab.pro",
		"GARMIN_CLIENT_ID":          "garmin-client",
		"GARMIN_CLIENT_SECRET":      "garmin-secret",
		"GARMIN_OAUTH_REDIRECT_URL": "https://grindlab.pro/oauth/callback",
		"GARMIN_WEBHOOK_SECRET":     "12345678901234567890123456789012",
		"OPENROUTER_REGION":         "eu",
		"OPENROUTER_DATA_POLICY":    "no_training",
	}
}
