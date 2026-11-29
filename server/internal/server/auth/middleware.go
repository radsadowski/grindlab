package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/radosny/vcoach/server/internal/entities"
	"github.com/radosny/vcoach/server/internal/server/httpx"
)

type accountContextKey struct{}

func withAccount(ctx context.Context, account entities.Account) context.Context {
	return context.WithValue(ctx, accountContextKey{}, account)
}

func accountFromContext(ctx context.Context) entities.Account {
	account, _ := ctx.Value(accountContextKey{}).(entities.Account)
	return account
}

// Authenticator is an identity resolver from an Authorization header to a
// tenant-owned account. It must verify vendor claims before resolving identity.
type Authenticator interface {
	Authenticate(ctx context.Context, rawToken string) (entities.Account, error)
}

// CoachingEntitlements is the authoritative request-time entitlement check.
// It is evaluated on the server clock, never on client-supplied trial state.
type CoachingEntitlements interface {
	RequireCoaching(ctx context.Context, athleteID uuid.UUID) (entities.Account, error)
}

// AccountReader returns the authoritative, non-mutating entitlement state.
type AccountReader interface {
	Current(ctx context.Context, athleteID uuid.UUID) (entities.Account, error)
}

// AccountAccess combines request-time authorization with the session view.
type AccountAccess interface {
	CoachingEntitlements
	AccountReader
}

// AuthorizationSession is the public subset of the authenticated account.
type AuthorizationSession struct {
	AthleteID   string    `json:"athleteId"`
	Entitlement string    `json:"entitlement"`
	Locale      string    `json:"locale"`
	TrialEndsAt time.Time `json:"trialEndsAt"`
}

// Middleware performs Cognito authentication. Unknown/missing/erroring tokens
// result in a generic 401 rather than a fallback to an unauthenticated athlete.
func Middleware(authenticator Authenticator) func(http.Handler) http.Handler {
	if authenticator == nil {
		return func(next http.Handler) http.Handler { return next }
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			raw := strings.TrimSpace(r.Header.Get("Authorization"))
			const prefix = "bearer "
			if len(raw) <= len(prefix) || !strings.EqualFold(raw[:len(prefix)], prefix) {
				httpx.WriteJSON(w, http.StatusUnauthorized, httpx.ErrorResponse{Error: "authentication required"})
				return
			}

			account, err := authenticator.Authenticate(r.Context(), strings.TrimSpace(raw[len(prefix):]))
			if err != nil {
				if errors.Is(err, ErrUnauthorized) {
					httpx.WriteJSON(w, http.StatusUnauthorized, httpx.ErrorResponse{Error: "authentication failed"})
					return
				}
				httpx.WriteError(w, err)
				return
			}

			ctx := httpx.WithAthleteID(withAccount(r.Context(), account), account.AthleteID)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// CoachingMiddleware rejects expired trials and unpaid/suspended accounts from
// protected coaching endpoints. The session endpoint remains reachable so the
// client can render the current access state instead of silently failing.
func CoachingMiddleware(entitlements CoachingEntitlements) func(http.Handler) http.Handler {
	if entitlements == nil {
		return func(next http.Handler) http.Handler { return next }
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			athleteID := httpx.AthleteID(r.Context())
			if athleteID == uuid.Nil {
				httpx.WriteJSON(w, http.StatusUnauthorized, httpx.ErrorResponse{Error: "authentication required"})
				return
			}
			account, err := entitlements.RequireCoaching(r.Context(), athleteID)
			if err != nil {
				httpx.WriteError(w, err)
				return
			}
			next.ServeHTTP(w, r.WithContext(withAccount(r.Context(), account)))
		})
	}
}

// Session exposes only entitlement-related data. Cognito subjects and normalized
// emails are not included in the response.
func Session(accounts AccountReader) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		account := accountFromContext(r.Context())
		if account.AthleteID == uuid.Nil {
			httpx.WriteJSON(w, http.StatusUnauthorized, httpx.ErrorResponse{Error: "authentication required"})
			return
		}
		if accounts == nil {
			httpx.WriteJSON(w, http.StatusServiceUnavailable, httpx.ErrorResponse{Error: "account access is unavailable"})
			return
		}
		current, err := accounts.Current(r.Context(), account.AthleteID)
		if err != nil {
			httpx.WriteError(w, err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, AuthorizationSession{
			AthleteID:   current.AthleteID.String(),
			Entitlement: current.Entitlement,
			Locale:      current.Locale,
			TrialEndsAt: current.TrialEndsAt,
		})
	}
}
