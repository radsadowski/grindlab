// Package config loads the server configuration from environment variables.
package config

import (
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/kelseyhightower/envconfig"
)

// Config holds all server configuration. It is deliberately flat: every field
// maps to one environment variable documented in .env.example.
type Config struct {
	Environment            string        `envconfig:"ENVIRONMENT" default:"development"`
	DatabaseURL            string        `envconfig:"DATABASE_URL"`
	Port                   string        `envconfig:"PORT" default:"8080"`
	LLMBaseURL             string        `envconfig:"LLM_BASE_URL"`
	LLMAPIKey              string        `envconfig:"LLM_API_KEY"`
	LLMModel               string        `envconfig:"LLM_MODEL"`
	GarminAPIKey           string        `envconfig:"GARMIN_API_KEY"`
	SyncInterval           time.Duration `envconfig:"-"`
	SyncIntervalMinutes    int           `envconfig:"SYNC_INTERVAL_MIN" default:"60"`
	CognitoUserPoolID      string        `envconfig:"COGNITO_USER_POOL_ID"`
	AWSRegion              string        `envconfig:"AWS_REGION"`
	CognitoClientID        string        `envconfig:"COGNITO_CLIENT_ID"`
	CognitoDomain          string        `envconfig:"COGNITO_DOMAIN"`
	GarminClientID         string        `envconfig:"GARMIN_CLIENT_ID"`
	GarminClientSecret     string        `envconfig:"GARMIN_CLIENT_SECRET"`
	GarminOAuthRedirectURL string        `envconfig:"GARMIN_OAUTH_REDIRECT_URL"`
	GarminWebhookSecret    string        `envconfig:"GARMIN_WEBHOOK_SECRET"`
	OpenRouterDataPolicy   string        `envconfig:"OPENROUTER_DATA_POLICY"`
	OpenRouterRegion       string        `envconfig:"OPENROUTER_REGION"`
}

// Load decodes environment variables through envconfig, then applies the
// domain's synchronization and production validation rules.
func Load() (Config, error) {
	var cfg Config
	if err := envconfig.Process("", &cfg); err != nil {
		return Config{}, fmt.Errorf("config: %w", err)
	}

	cfg.Environment = strings.ToLower(cfg.Environment)
	cfg.OpenRouterRegion = strings.ToLower(cfg.OpenRouterRegion)
	if cfg.Environment != "development" && cfg.Environment != "staging" && cfg.Environment != "production" {
		return Config{}, fmt.Errorf("config: ENVIRONMENT must be development, staging or production, got %q", cfg.Environment)
	}
	if cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("config: DATABASE_URL is required")
	}
	if cfg.Port == "" {
		cfg.Port = "8080"
	}
	if cfg.SyncIntervalMinutes <= 0 {
		return Config{}, fmt.Errorf("config: SYNC_INTERVAL_MIN must be a positive integer, got %d", cfg.SyncIntervalMinutes)
	}
	cfg.SyncInterval = time.Duration(cfg.SyncIntervalMinutes) * time.Minute

	if cfg.Environment == "production" {
		if err := validateProduction(cfg); err != nil {
			return Config{}, err
		}
	}

	return cfg, nil
}

func validateProduction(cfg Config) error {
	required := []struct {
		name  string
		value string
	}{
		{"COGNITO_USER_POOL_ID", cfg.CognitoUserPoolID},
		{"COGNITO_CLIENT_ID", cfg.CognitoClientID},
		{"GARMIN_CLIENT_ID", cfg.GarminClientID},
		{"GARMIN_CLIENT_SECRET", cfg.GarminClientSecret},
	}
	for _, item := range required {
		if item.value == "" {
			return fmt.Errorf("config: %s is required in production", item.name)
		}
	}

	for name, value := range map[string]string{
		"COGNITO_DOMAIN":            cfg.CognitoDomain,
		"GARMIN_OAUTH_REDIRECT_URL": cfg.GarminOAuthRedirectURL,
	} {
		if err := requireHTTPSURL(name, value); err != nil {
			return err
		}
	}

	if cfg.AWSRegion == "" {
		return fmt.Errorf("config: AWS_REGION is required in production")
	}
	if cfg.GarminWebhookSecret == "" {
		return fmt.Errorf("config: GARMIN_WEBHOOK_SECRET is required in production")
	}
	if len(cfg.GarminWebhookSecret) < 32 {
		return fmt.Errorf("config: GARMIN_WEBHOOK_SECRET must contain at least 32 characters in production")
	}
	if cfg.OpenRouterRegion != "" && cfg.OpenRouterRegion != "eu" && cfg.OpenRouterRegion != "us" && cfg.OpenRouterRegion != "global" {
		return fmt.Errorf("config: OPENROUTER_REGION must be eu, us, global or empty, got %q", cfg.OpenRouterRegion)
	}
	if cfg.OpenRouterDataPolicy != "no_training" && cfg.OpenRouterDataPolicy != "zero_retention" {
		return fmt.Errorf("config: OPENROUTER_DATA_POLICY must be no_training or zero_retention in production")
	}
	return nil
}

func requireHTTPSURL(name, raw string) error {
	if raw == "" {
		return fmt.Errorf("config: %s is required in production", name)
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return fmt.Errorf("config: %s must be an absolute HTTPS URL in production", name)
	}
	return nil
}
