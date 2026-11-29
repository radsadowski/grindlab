package config

import (
	"reflect"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestConfigFieldsUseEnvconfigMappings(t *testing.T) {
	t.Parallel()
	r := require.New(t)
	typ := reflect.TypeOf(Config{})
	fields := map[string]string{
		"Environment":            "development",
		"DatabaseURL":            "",
		"Port":                   "8080",
		"LLMBaseURL":             "",
		"LLMAPIKey":              "",
		"LLMModel":               "",
		"GarminAPIKey":           "",
		"SyncIntervalMinutes":    "60",
		"CognitoUserPoolID":      "",
		"AWSRegion":              "",
		"CognitoClientID":        "",
		"CognitoDomain":          "",
		"GarminClientID":         "",
		"GarminClientSecret":     "",
		"GarminOAuthRedirectURL": "",
		"GarminWebhookSecret":    "",
		"OpenRouterDataPolicy":   "",
		"OpenRouterRegion":       "",
	}

	for name, defaultValue := range fields {
		field, ok := typ.FieldByName(name)
		if !ok {
			if name == "SyncIntervalMinutes" {
				r.Fail("add an explicit envconfig duration field", "minute-based configuration needs its own field")
			}
			r.Failf("missing expected field %s", name)
			continue
		}
		tag := field.Tag.Get("envconfig")
		r.NotEmpty(tag, "%s must use envconfig mapping", name)
		if defaultValue != "" {
			r.Equal(defaultValue, field.Tag.Get("default"), "%s must preserve its default", name)
		}
	}
}
