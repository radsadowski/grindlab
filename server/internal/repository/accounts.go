package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/radosny/vcoach/server/internal/entities"
)

const accountColumns = `athlete_id, cognito_subject, normalized_email, email_verified_at, trial_started_at, trial_ends_at, entitlement, locale, created_at, updated_at`

// CreateAccountInput is the immutable, verified identity and initial trial metadata.
type CreateAccountInput struct {
	CognitoSubject  string
	NormalizedEmail string
	Locale          string
	TrialStartedAt  time.Time
	TrialEndsAt     time.Time
	EmailVerifiedAt time.Time
}

// EnsureAccount inserts an athlete's first and only trial, or returns the
// existing account for an idempotent replay of the same Cognito subject.
func (r *Repository) EnsureAccount(ctx context.Context, input CreateAccountInput) (entities.Account, error) {
	const insert = `
		WITH new_athlete AS (
			INSERT INTO athletes (id, name, is_default)
			VALUES (gen_random_uuid(), 'Athlete', false)
			RETURNING id
		)
		INSERT INTO accounts (athlete_id, cognito_subject, normalized_email, email_verified_at, trial_started_at, trial_ends_at, entitlement, locale)
		SELECT id, $1, $2, $3, $4, $5, 'trialing', $6 FROM new_athlete
		ON CONFLICT (cognito_subject) DO NOTHING
		RETURNING ` + accountColumns

	locale := input.Locale
	if locale == "" {
		locale = entities.LocaleEnglish
	}

	var account entities.Account
	err := r.WithTx(ctx, func(tx *Repository) error {
		err := tx.db.GetContext(ctx, &account, insert,
			input.CognitoSubject,
			input.NormalizedEmail,
			input.EmailVerifiedAt,
			input.TrialStartedAt,
			input.TrialEndsAt,
			locale,
		)
		if err == nil {
			return nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("create account: %w", err)
		}
		return nil
	})
	if err != nil {
		return entities.Account{}, err
	}
	if account.AthleteID != uuid.Nil {
		return account, nil
	}
	return r.GetAccountBySubject(ctx, input.CognitoSubject)
}

// GetAccountBySubject resolves only the Cognito-subject’s account, never another athlete.
func (r *Repository) GetAccountBySubject(ctx context.Context, subject string) (entities.Account, error) {
	const query = `SELECT ` + accountColumns + ` FROM accounts WHERE cognito_subject = $1`

	var account entities.Account
	if err := r.db.GetContext(ctx, &account, query, subject); err != nil {
		return entities.Account{}, err
	}
	return account, nil
}

// GetAccountByAthlete resolves an account through an already identity-validated athlete ID.
func (r *Repository) GetAccountByAthlete(ctx context.Context, athleteID uuid.UUID) (entities.Account, error) {
	const query = `SELECT ` + accountColumns + ` FROM accounts WHERE athlete_id = $1`

	var account entities.Account
	if err := r.db.GetContext(ctx, &account, query, athleteID); err != nil {
		return entities.Account{}, err
	}
	return account, nil
}
