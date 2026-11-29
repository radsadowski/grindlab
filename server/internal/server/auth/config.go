package auth

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"

	"github.com/radosny/vcoach/server/internal/config"
	"github.com/radosny/vcoach/server/internal/service/account"
)

// NewConfiguredCognitoAuthenticator binds Cognito issuer and audience settings
// to the library's remote JWKS lifecycle, with bounded metadata fetches.
func NewConfiguredCognitoAuthenticator(ctx context.Context, cfg config.Config, accounts *account.Service) (*CognitoAuthenticator, error) {
	if cfg.CognitoUserPoolID == "" || cfg.CognitoClientID == "" || cfg.AWSRegion == "" {
		return nil, fmt.Errorf("auth: Cognito pool, application client and region are required")
	}
	ctx = withBoundedHTTPClient(ctx)
	issuer := fmt.Sprintf("https://cognito-idp.%s.amazonaws.com/%s", cfg.AWSRegion, cfg.CognitoUserPoolID)
	keySet := oidc.NewRemoteKeySet(ctx, issuer+"/.well-known/jwks.json")
	verifier := oidc.NewVerifier(issuer, keySet, &oidc.Config{ClientID: cfg.CognitoClientID})
	return NewCognitoAuthenticator(verifier, accounts), nil
}

func withBoundedHTTPClient(ctx context.Context) context.Context {
	return oidc.ClientContext(ctx, &http.Client{Timeout: 15 * time.Second})
}
