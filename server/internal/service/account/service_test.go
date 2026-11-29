package account_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/service/account"
	"github.com/radosny/vcoach/server/internal/testing/database"
)

func TestVerifiedIdentityStartsExactlyOneWeekOfAccess(t *testing.T) {
	t.Parallel()
	service, _, subject, verifiedAt := setupAccountService(t)
	ctx := context.Background()
	verified, err := service.EnsureVerified(ctx, account.Identity{
		Subject:       subject,
		Email:         " Athlete+Test@Example.COM ",
		EmailVerified: true,
		Locale:        "pl",
	})
	require.NoError(t, err)
	require.Equal(t, "athlete+test@example.com", verified.NormalizedEmail)
	require.True(t, verified.TrialStartedAt.Equal(verifiedAt.now), "trial start instant matches verified identity")
	require.True(t, verified.TrialEndsAt.Equal(verifiedAt.now.Add(7*24*time.Hour)), "trial expires exactly seven days after verification")
	require.Equal(t, "trialing", verified.Entitlement)
	require.Equal(t, "pl", verified.Locale)

	_, err = service.RequireCoaching(ctx, verified.AthleteID)
	require.NoError(t, err, "an active trial must allow coaching")
}

func TestTrialExpiresExactlyAtCutoffAndReplayCannotRenew(t *testing.T) {
	t.Parallel()
	service, repositoryAdapter, subject, verifiedAt := setupAccountService(t)
	ctx := context.Background()
	first, err := service.EnsureVerified(ctx, account.Identity{
		Subject:       subject,
		Email:         "athlete@example.com",
		EmailVerified: true,
	})
	require.NoError(t, err)

	verifiedAt.now = verifiedAt.now.Add(7 * 24 * time.Hour)
	_, err = service.RequireCoaching(ctx, first.AthleteID)
	require.Error(t, err, "the trial already expires at its exact end instant")

	currentView, err := service.Current(ctx, first.AthleteID)
	require.NoError(t, err)
	require.Equal(t, "expired", currentView.Entitlement, "session state reflects the trusted clock")
	stored, err := repositoryAdapter.GetAccountByAthlete(ctx, first.AthleteID)
	require.NoError(t, err)
	require.Equal(t, "trialing", stored.Entitlement, "reading trial state does not rewrite the stored entitlement")

	replayed, err := service.EnsureVerified(ctx, account.Identity{Subject: subject, Email: "athlete@example.com", EmailVerified: true})
	require.NoError(t, err)
	current, err := repositoryAdapter.GetAccountByAthlete(ctx, first.AthleteID)
	require.NoError(t, err)
	require.Equal(t, first.AthleteID, replayed.AthleteID)
	require.True(t, first.TrialStartedAt.Equal(current.TrialStartedAt), "original trial start instant is preserved")
}

func TestVerifiedIdentityCannotBeReplayedForAnotherTrial(t *testing.T) {
	t.Parallel()
	service, _, _, _ := setupAccountService(t)
	ctx := context.Background()
	first, err := service.EnsureVerified(ctx, account.Identity{Subject: "first-user", Email: "Same@example.com", EmailVerified: true})
	require.NoError(t, err)

	_, err = service.EnsureVerified(ctx, account.Identity{Subject: "other-user", Email: "same@example.com", EmailVerified: true})
	require.Error(t, err, "duplicate verified email must not permit another trial")

	_, err = service.RequireCoaching(ctx, first.AthleteID)
	require.NoError(t, err)
}

func TestIdentityVerificationRejectsMissingEmailAndUnverifiedState(t *testing.T) {
	t.Parallel()
	service, _, _, _ := setupAccountService(t)
	ctx := context.Background()

	for _, test := range []struct {
		name  string
		input account.Identity
	}{
		{name: "blank email", input: account.Identity{Subject: "subject", Email: " ", EmailVerified: true}},
		{name: "unverified email", input: account.Identity{Subject: "subject", Email: "athlete@example.com", EmailVerified: false}},
	} {
		t.Run(test.name, func(t *testing.T) {
			_, err := service.EnsureVerified(ctx, test.input)
			require.Error(t, err)
		})
	}
}

func TestRejectsUnsupportedLocale(t *testing.T) {
	t.Parallel()
	service, _, subject, _ := setupAccountService(t)
	ctx := context.Background()
	_, err := service.EnsureVerified(ctx, account.Identity{Subject: subject, Email: "athlete@example.com", EmailVerified: true, Locale: "fr"})
	require.Error(t, err)
}

type fakeClock struct {
	now time.Time
}

func (c *fakeClock) Now() time.Time {
	return c.now
}

func setupAccountService(t *testing.T) (*account.Service, *repository.Repository, string, *fakeClock) {
	t.Helper()
	db := database.SetupDB(t)
	repo := repository.New(db)
	clock := &fakeClock{now: time.Date(2026, 11, 1, 12, 0, 0, 0, time.UTC)}
	service := account.New(repo, func() time.Time { return clock.now })
	return service, repo, uuid.New().String(), clock
}
