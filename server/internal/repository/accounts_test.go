package repository_test

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/testing/database"
)

func TestAccountLifecycleAndTenantIsolation(t *testing.T) {
	t.Parallel()
	r := require.New(t)
	db := database.SetupDB(t)
	repo := repository.New(db)
	ctx := context.Background()
	verifiedAt := time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC)
	input := repository.CreateAccountInput{
		CognitoSubject:  "cognito-subject-1",
		NormalizedEmail: "verified@example.com",
		Locale:          "pl",
		TrialStartedAt:  verifiedAt,
		TrialEndsAt:     verifiedAt.Add(7 * 24 * time.Hour),
		EmailVerifiedAt: verifiedAt,
	}
	account, err := repo.EnsureAccount(ctx, input)
	r.NoError(err)
	r.NotEqual(uuid.Nil, account.AthleteID)
	r.Equal("cognito-subject-1", account.CognitoSubject)
	r.Equal("verified@example.com", account.NormalizedEmail)
	r.Equal("pl", account.Locale)
	r.True(account.TrialStartedAt.Equal(input.TrialStartedAt), "trial start instant must not drift")
	r.True(account.TrialEndsAt.Equal(input.TrialEndsAt), "trial expiry instant must not drift")
	r.Equal("trialing", account.Entitlement)

	// A replay of the same verified identity cannot start another trial.
	replayed, err := repo.EnsureAccount(ctx, input)
	r.NoError(err)
	r.Equal(account.AthleteID, replayed.AthleteID)
	r.True(replayed.TrialStartedAt.Equal(input.TrialStartedAt), "replay must keep the original trial start instant")
	r.True(replayed.TrialEndsAt.Equal(input.TrialEndsAt), "replay must keep the original trial expiry instant")

	otherTenant, err := repo.EnsureAccount(ctx, repository.CreateAccountInput{
		CognitoSubject:  "cognito-subject-2",
		NormalizedEmail: "another@example.com",
		TrialStartedAt:  verifiedAt,
		TrialEndsAt:     verifiedAt.Add(7 * 24 * time.Hour),
		EmailVerifiedAt: verifiedAt,
	})
	r.NoError(err)
	r.NotEqual(account.AthleteID, otherTenant.AthleteID)

	got, err := repo.GetAccountBySubject(ctx, account.CognitoSubject)
	r.NoError(err)
	r.Equal(account.AthleteID, got.AthleteID)

	_, err = repo.GetAccountByAthlete(ctx, otherTenant.AthleteID)
	r.NoError(err)

	_, err = repo.GetAccountByAthlete(ctx, uuid.New())
	r.True(errors.Is(err, sql.ErrNoRows), "missing identity must not resolve to any athlete")
}

func TestAccountUniquenessAcrossVerifiedEmails(t *testing.T) {
	t.Parallel()
	r := require.New(t)
	db := database.SetupDB(t)
	repo := repository.New(db)
	ctx := context.Background()
	verifiedAt := time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC)

	_, err := repo.EnsureAccount(ctx, repository.CreateAccountInput{
		CognitoSubject:  "first-subject",
		NormalizedEmail: "duplicate@example.com",
		TrialStartedAt:  verifiedAt,
		TrialEndsAt:     verifiedAt.Add(7 * 24 * time.Hour),
		EmailVerifiedAt: verifiedAt,
	})
	r.NoError(err)

	_, err = repo.EnsureAccount(ctx, repository.CreateAccountInput{
		CognitoSubject:  "second-subject",
		NormalizedEmail: "duplicate@example.com",
		TrialStartedAt:  verifiedAt,
		TrialEndsAt:     verifiedAt.Add(7 * 24 * time.Hour),
		EmailVerifiedAt: verifiedAt,
	})
	r.Error(err)
}
