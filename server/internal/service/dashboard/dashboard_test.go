package dashboard_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/internal/entities"
	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/service/dashboard"
	"github.com/radosny/vcoach/server/internal/testing/database"
)

func TestService(t *testing.T) {
	t.Parallel()
	r := require.New(t)

	// given
	db := database.SetupDB(t)
	repo := repository.New(db)
	svc := dashboard.New(repo)
	ctx := context.Background()
	athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
	r.NoError(err)

	sleepScore := 82
	sleepHours := 7.5
	hrv := 64
	weight := 72.4
	_, err = repo.UpsertDailyHealth(ctx, entities.DailyHealth{
		AthleteID:  athleteID,
		Day:        entities.Date(time.Now().UTC()),
		SleepScore: &sleepScore,
		SleepHours: &sleepHours,
		HRVMS:      &hrv,
		WeightKg:   &weight,
		Raw:        []byte(`{}`),
	})
	r.NoError(err)

	distanceM := 8000.0
	avgHR := 150
	_, err = repo.UpsertActivity(ctx, entities.Activity{
		AthleteID:   athleteID,
		ExternalID:  "dash-1",
		Sport:       "running",
		SportFamily: "run",
		StartTime:   time.Now().UTC().AddDate(0, 0, -1),
		DurationSec: 2400,
		DistanceM:   &distanceM,
		AvgHR:       &avgHR,
		Raw:         []byte(`{}`),
	})
	r.NoError(err)

	t.Run("returns health rows and activities in the window", func(t *testing.T) {
		r := require.New(t)

		// when
		health, err := svc.DailyHealth(ctx, athleteID, 30)
		r.NoError(err)
		activities, err := svc.Activities(ctx, athleteID, 30)
		r.NoError(err)

		// then
		r.Len(health, 1)
		r.Equal(sleepScore, *health[0].SleepScore)
		r.Len(activities, 1)
		r.Equal("dash-1", activities[0].ExternalID)
	})

	t.Run("window filtering excludes older data", func(t *testing.T) {
		r := require.New(t)

		// when: one-day window excludes yesterday's activity and today's row is included
		activities, err := svc.Activities(ctx, athleteID, 1)
		r.NoError(err)
		r.Empty(activities)

		health, err := svc.DailyHealth(ctx, athleteID, 1)
		r.NoError(err)
		r.Len(health, 1)
	})

	t.Run("validates the days parameter", func(t *testing.T) {
		r := require.New(t)

		// when / then
		_, err := svc.DailyHealth(ctx, athleteID, 91)
		r.ErrorContains(err, "between 1 and 90")

		_, err = svc.Activities(ctx, athleteID, -1)
		r.ErrorContains(err, "between 1 and 90")

		// zero means the default (30), not an error
		_, err = svc.DailyHealth(ctx, athleteID, 0)
		r.NoError(err)
	})
}
