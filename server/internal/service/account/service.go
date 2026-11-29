// Package account turns verified external identities into owned athlete
// accounts and evaluates current trial entitlements against a trusted clock.
package account

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/radosny/vcoach/server/internal/entities"
	domainerrors "github.com/radosny/vcoach/server/internal/errors"
	"github.com/radosny/vcoach/server/internal/repository"
)

// Identity is the verified claim set returned by the OIDC provider, not an
// unvalidated email or athlete ID submitted by a client.
type Identity struct {
	Subject       string
	Email         string
	EmailVerified bool
	Locale        string
}

// Service creates trial accounts and evaluates their current entitlement.
type Service struct {
	repo *repository.Repository
	now  func() time.Time
}

// New creates an account lifecycle service. The clock is injected so trial
// boundaries are reproducible and production always uses real time.
func New(repo *repository.Repository, now func() time.Time) *Service {
	if now == nil {
		now = time.Now
	}
	return &Service{repo: repo, now: now}
}

// EnsureVerified returns the account for a verified Cognito identity.
// One trial is created per normalized email; replaying identity through
// different subjects cannot produce a second trial or another athlete.
func (s *Service) EnsureVerified(ctx context.Context, input Identity) (entities.Account, error) {
	if strings.TrimSpace(input.Subject) == "" {
		return entities.Account{}, domainerrors.NewValidationError("identity subject is required")
	}
	if !input.EmailVerified {
		return entities.Account{}, domainerrors.NewValidationError("email must be verified before trial activation")
	}
	normalizedEmail, err := normalizedEmail(input.Email)
	if err != nil {
		return entities.Account{}, err
	}
	locale := input.Locale
	if locale == "" {
		locale = entities.LocaleEnglish
	}
	if locale != entities.LocaleEnglish && locale != entities.LocalePolish {
		return entities.Account{}, domainerrors.NewValidationError("unsupported locale %q", locale)
	}

	account, err := s.repo.GetAccountBySubject(ctx, input.Subject)
	if err == nil {
		if account.NormalizedEmail != normalizedEmail {
			return entities.Account{}, domainerrors.NewConflictError("identity email does not match the stored athlete email")
		}
		return account, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return entities.Account{}, fmt.Errorf("get account by subject: %w", err)
	}

	now := s.now()
	return s.repo.EnsureAccount(ctx, repository.CreateAccountInput{
		CognitoSubject:  input.Subject,
		NormalizedEmail: normalizedEmail,
		Locale:          locale,
		TrialStartedAt:  now,
		TrialEndsAt:     now.Add(7 * 24 * time.Hour),
		EmailVerifiedAt: now,
	})
}

// Current returns the account with trial state evaluated against the service
// clock. It does not deny access; callers use it to show the authoritative
// access state without renewing or mutating the trial.
func (s *Service) Current(ctx context.Context, athleteID uuid.UUID) (entities.Account, error) {
	account, err := s.repo.GetAccountByAthlete(ctx, athleteID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return entities.Account{}, domainerrors.NewNotFoundError("athlete account was not found")
		}
		return entities.Account{}, fmt.Errorf("get account by athlete: %w", err)
	}
	return s.effective(account), nil
}

func (s *Service) effective(account entities.Account) entities.Account {
	if account.Entitlement == entities.EntitlementTrialing && !s.now().Before(account.TrialEndsAt) {
		account.Entitlement = entities.EntitlementExpired
	}
	return account
}

// RequireCoaching checks the authoritative entitlement at request time. An
// expired/suspended or as-yet unpaid athlete cannot be forwarded to coaching by
// replacing an athlete ID or using a different email alias.
func (s *Service) RequireCoaching(ctx context.Context, athleteID uuid.UUID) (entities.Account, error) {
	account, err := s.repo.GetAccountByAthlete(ctx, athleteID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return entities.Account{}, domainerrors.NewNotFoundError("athlete account was not found")
		}
		return entities.Account{}, fmt.Errorf("get account by athlete: %w", err)
	}

	account = s.effective(account)
	switch account.Entitlement {
	case entities.EntitlementTrialing, entities.EntitlementActive, entities.EntitlementPastDue, entities.EntitlementGrace:
		return account, nil
	}
	return entities.Account{}, domainerrors.NewConflictError("an active subscription is required for coaching")
}

func normalizedEmail(raw string) (string, error) {
	addr, err := mail.ParseAddress(strings.TrimSpace(strings.ToLower(raw)))
	if err != nil || addr.Address == "" {
		return "", domainerrors.NewValidationError("a valid verified email is required")
	}
	return addr.Address, nil
}
