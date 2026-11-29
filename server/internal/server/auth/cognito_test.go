package auth_test

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/server/auth"
	"github.com/radosny/vcoach/server/internal/service/account"
	"github.com/radosny/vcoach/server/internal/testing/database"
)

const (
	testIssuer = "cognito-fixture"
	testClient = "grindlab-test-user"
	testKeyID  = "test-signing-key"
)

func TestValidCognitoTokenCreatesVerifiedSession(t *testing.T) {
	t.Parallel()
	authenticator, key, _ := setupAuthenticator(t)
	subject := uuid.New()
	token := signTestToken(t, key, testIssuer, testClient, subject.String(), "Verified@Example.com", "pl", time.Now().Add(time.Hour))

	account, err := authenticator.Authenticate(context.Background(), token)
	require.NoError(t, err)
	require.Equal(t, subject.String(), account.CognitoSubject)
	require.Equal(t, "verified@example.com", account.NormalizedEmail)
	require.Equal(t, "pl", account.Locale)
	require.Equal(t, "trialing", account.Entitlement)
}

func TestCognitoRejectsInvalidTokens(t *testing.T) {
	t.Parallel()
	authenticator, key, _ := setupAuthenticator(t)
	unknownKey := newTestKey(t)
	subject := uuid.NewString()
	tests := map[string]string{
		"unknown signing key":        signTestToken(t, unknownKey, testIssuer, testClient, subject, "athlete@example.com", "en", time.Now().Add(time.Hour)),
		"wrong application audience": signTestToken(t, key, testIssuer, "another-client", subject, "athlete@example.com", "en", time.Now().Add(time.Hour)),
		"wrong issuer":               signTestToken(t, key, "another-issuer", testClient, subject, "athlete@example.com", "en", time.Now().Add(time.Hour)),
		"expired token":              signTestToken(t, key, testIssuer, testClient, subject, "athlete@example.com", "en", time.Now().Add(-time.Hour)),
		"missing expiry":             signTestTokenWithoutExpiry(t, key, subject),
		"malformed token":            "not-a-jwt",
	}

	for name, token := range tests {
		t.Run(name, func(t *testing.T) {
			_, err := authenticator.Authenticate(context.Background(), token)
			require.ErrorIs(t, err, auth.ErrUnauthorized)
		})
	}
	_, err := authenticator.Authenticate(context.Background(), "")
	require.ErrorIs(t, err, auth.ErrUnauthorized)
}

func TestUnverifiedEmailCannotStartTrial(t *testing.T) {
	t.Parallel()
	authenticator, key, _ := setupAuthenticator(t)
	token := signTestTokenVerified(t, key, false, uuid.NewString(), "unverified@example.com")

	_, err := authenticator.Authenticate(context.Background(), token)
	require.Error(t, err)
	require.NotErrorIs(t, err, auth.ErrUnauthorized)
}

func TestSameEmailCannotClaimAnotherCognitoSubject(t *testing.T) {
	t.Parallel()
	authenticator, key, _ := setupAuthenticator(t)
	rightToken := signTestToken(t, key, testIssuer, testClient, "old-subject", "same@example.com", "pl", time.Now().Add(time.Hour))
	_, err := authenticator.Authenticate(context.Background(), rightToken)
	require.NoError(t, err)

	wrongSubjectToken := signTestToken(t, key, testIssuer, testClient, "new-subject", "same@example.com", "pl", time.Now().Add(time.Hour))
	_, err = authenticator.Authenticate(context.Background(), wrongSubjectToken)
	require.Error(t, err, "same email cannot claim a different subject than the original")

	otherToken := signTestToken(t, key, testIssuer, testClient, uuid.NewString(), "same@example.com", "pl", time.Now().Add(time.Hour))
	_, err = authenticator.Authenticate(context.Background(), otherToken)
	require.Error(t, err)
}

func TestSessionReturnsOnlyEntitlementData(t *testing.T) {
	t.Parallel()
	authenticator, key, _, service := setupAuthenticatorAndService(t)
	subject := uuid.New()
	token := signTestToken(t, key, testIssuer, testClient, subject.String(), "verified@example.com", "pl", time.Now().Add(time.Hour))
	request := httptest.NewRequest(http.MethodGet, "/api/auth/session", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	auth.Middleware(authenticator)(auth.Session(service)).ServeHTTP(response, request)

	require.Equal(t, http.StatusOK, response.Code)
	var session auth.AuthorizationSession
	require.NoError(t, json.Unmarshal(response.Body.Bytes(), &session))
	require.NotEmpty(t, session.AthleteID)
	require.Equal(t, "trialing", session.Entitlement)
	require.Equal(t, "pl", session.Locale)
	require.NotContains(t, response.Body.String(), subject.String())
	require.NotContains(t, response.Body.String(), "verified@example.com")
}

func TestDistinctCognitoSubjectsKeepDistinctAthletes(t *testing.T) {
	t.Parallel()
	authenticator, key, _, service := setupAuthenticatorAndService(t)
	firstToken := signTestToken(t, key, testIssuer, testClient, uuid.NewString(), "first@example.com", "en", time.Now().Add(time.Hour))
	secondToken := signTestToken(t, key, testIssuer, testClient, uuid.NewString(), "second@example.com", "pl", time.Now().Add(time.Hour))

	first, err := authenticator.Authenticate(context.Background(), firstToken)
	require.NoError(t, err)
	second, err := authenticator.Authenticate(context.Background(), secondToken)
	require.NoError(t, err)
	require.NotEqual(t, first.AthleteID, second.AthleteID)
	require.NotEqual(t, first.CognitoSubject, second.CognitoSubject)

	handler := auth.Middleware(authenticator)(auth.Session(service))
	firstSession := sessionFor(t, handler, firstToken)
	secondSession := sessionFor(t, handler, secondToken)
	require.Equal(t, first.AthleteID.String(), firstSession.AthleteID)
	require.Equal(t, second.AthleteID.String(), secondSession.AthleteID)
	require.NotEqual(t, firstSession.AthleteID, secondSession.AthleteID)
}

func sessionFor(t *testing.T, handler http.Handler, token string) auth.AuthorizationSession {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/api/auth/session", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	require.Equal(t, http.StatusOK, response.Code)
	var session auth.AuthorizationSession
	require.NoError(t, json.Unmarshal(response.Body.Bytes(), &session))
	return session
}

func TestExpiredTrialIsDeniedByCoachingMiddleware(t *testing.T) {
	t.Parallel()
	authenticator, key, clock, service := setupAuthenticatorAndService(t)
	token := signTestToken(t, key, testIssuer, testClient, uuid.NewString(), "trial@example.com", "en", time.Now().Add(time.Hour))
	account, err := authenticator.Authenticate(context.Background(), token)
	require.NoError(t, err)

	clock.now = account.TrialEndsAt
	request := httptest.NewRequest(http.MethodGet, "/api/plans", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	nextCalled := false
	protected := auth.Middleware(authenticator)(auth.CoachingMiddleware(service)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		nextCalled = true
	})))
	protected.ServeHTTP(response, request)

	require.Equal(t, http.StatusConflict, response.Code)
	require.False(t, nextCalled)
}

func setupAuthenticator(t *testing.T) (*auth.CognitoAuthenticator, *rsa.PrivateKey, *fakeClock) {
	t.Helper()
	authenticator, key, clock, _ := setupAuthenticatorAndService(t)
	return authenticator, key, clock
}

func setupAuthenticatorAndService(t *testing.T) (*auth.CognitoAuthenticator, *rsa.PrivateKey, *fakeClock, *account.Service) {
	t.Helper()
	key := newTestKey(t)
	db := database.SetupDB(t)
	clock := &fakeClock{now: time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC)}
	repo := repository.New(db)
	service := account.New(repo, func() time.Time { return clock.now })
	verifier := oidc.NewVerifier(testIssuer, &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}, &oidc.Config{ClientID: testClient})
	return auth.NewCognitoAuthenticator(verifier, service), key, clock, service
}

type fakeClock struct{ now time.Time }

func newTestKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	return key
}

func signTestTokenVerified(t *testing.T, key *rsa.PrivateKey, verified bool, subject, email string) string {
	t.Helper()
	header, _ := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT", "kid": testKeyID})
	claims, _ := json.Marshal(map[string]any{
		"iss":            testIssuer,
		"sub":            subject,
		"aud":            testClient,
		"exp":            time.Now().Add(time.Hour).Unix(),
		"email":          email,
		"email_verified": verified,
		"locale":         "en",
	})
	first := base64.RawURLEncoding.EncodeToString(header)
	second := base64.RawURLEncoding.EncodeToString(claims)
	digest := sha256.Sum256([]byte(first + "." + second))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	require.NoError(t, err)
	return first + "." + second + "." + base64.RawURLEncoding.EncodeToString(signature)
}

func signTestTokenWithoutExpiry(t *testing.T, key *rsa.PrivateKey, subject string) string {
	t.Helper()
	header, _ := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT", "kid": testKeyID})
	claims, _ := json.Marshal(map[string]any{
		"iss":            testIssuer,
		"sub":            subject,
		"aud":            testClient,
		"email":          "athlete@example.com",
		"email_verified": true,
		"locale":         "en",
	})
	first := base64.RawURLEncoding.EncodeToString(header)
	second := base64.RawURLEncoding.EncodeToString(claims)
	digest := sha256.Sum256([]byte(first + "." + second))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	require.NoError(t, err)
	return first + "." + second + "." + base64.RawURLEncoding.EncodeToString(signature)
}

func signTestToken(t *testing.T, key *rsa.PrivateKey, issuer, audience, subject, email, locale string, expiry time.Time) string {
	t.Helper()
	header, _ := json.Marshal(map[string]string{"alg": "RS256", "typ": "JWT", "kid": testKeyID})
	claims, _ := json.Marshal(map[string]any{
		"iss":            issuer,
		"sub":            subject,
		"aud":            audience,
		"exp":            expiry.Unix(),
		"email":          email,
		"email_verified": true,
		"locale":         locale,
	})
	first := base64.RawURLEncoding.EncodeToString(header)
	second := base64.RawURLEncoding.EncodeToString(claims)
	digest := sha256.Sum256([]byte(first + "." + second))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	require.NoError(t, err)
	return first + "." + second + "." + base64.RawURLEncoding.EncodeToString(signature)
}
