// Package auth verifies identity and entitlements at every protected API
// boundary, never accepting client-supplied athlete IDs as identity.
package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/coreos/go-oidc/v3/oidc"

	"github.com/radosny/vcoach/server/internal/entities"
	"github.com/radosny/vcoach/server/internal/service/account"
)

// ErrUnauthorized is safe to expose at an HTTP boundary; provider/JWT details
// stay in authoritative server validation logs, not user-facing error bodies.
var ErrUnauthorized = errors.New("authentication failed")

// TokenVerifier is the narrow OIDC boundary protected by production credentials
// (signing keys, issuer, audience and expiry), not by decoding arbitrary JWTs.
type TokenVerifier interface {
	Verify(ctx context.Context, rawIDToken string) (*oidc.IDToken, error)
}

// Authenticator validates Cognito claims and maps them to the account lifecycle.
type CognitoAuthenticator struct {
	verifier TokenVerifier
	accounts *account.Service
}

// NewCognitoAuthenticator creates an authenticated resolver from an independently
// configured verifier and the account service that provisions trials.
func NewCognitoAuthenticator(verifier TokenVerifier, accounts *account.Service) *CognitoAuthenticator {
	return &CognitoAuthenticator{verifier: verifier, accounts: accounts}
}

// Authenticate verifies the ID token first, then validates custom claims before
// resolving the athlete through their verified Cognito subject.
func (c *CognitoAuthenticator) Authenticate(ctx context.Context, rawToken string) (entities.Account, error) {
	if strings.TrimSpace(rawToken) == "" {
		return entities.Account{}, ErrUnauthorized
	}
	if c.verifier == nil || c.accounts == nil {
		return entities.Account{}, fmt.Errorf("authentication is not configured")
	}

	token, err := c.verifier.Verify(ctx, rawToken)
	if err != nil {
		return entities.Account{}, ErrUnauthorized
	}
	if token.Expiry.IsZero() {
		return entities.Account{}, ErrUnauthorized
	}
	var claims struct {
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Locale        string `json:"locale"`
	}
	if err := token.Claims(&claims); err != nil {
		return entities.Account{}, ErrUnauthorized
	}

	return c.accounts.EnsureVerified(ctx, account.Identity{
		Subject:       token.Subject,
		Email:         claims.Email,
		EmailVerified: claims.EmailVerified,
		Locale:        claims.Locale,
	})
}
