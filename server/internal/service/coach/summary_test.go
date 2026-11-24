package coach_test

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"go.uber.org/mock/gomock"

	"github.com/radosny/vcoach/server/internal/entities"
	"github.com/radosny/vcoach/server/internal/service/coach"
	"github.com/radosny/vcoach/server/internal/service/coach/mock"
	"github.com/radosny/vcoach/server/internal/service/goals"
)

func TestGenerateSummary(t *testing.T) {
	t.Parallel()

	t.Run("mixes goals, plan, activities and health into the prompt", func(t *testing.T) {
		r := require.New(t)

		// given
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, repo, athleteID := newCoach(t, llm)
		ctx := context.Background()

		goal, err := goals.New(repo).CreateGoal(ctx, athleteID, entities.CreateGoalInput{
			ActivityType: entities.GoalActivityBoulder,
			TargetMetric: entities.TargetMetricGrade,
			TargetValue:  "7A",
		})
		r.NoError(err)

		distanceM := 8000.0
		avgHR := 150
		_, err = repo.UpsertActivity(ctx, entities.Activity{
			AthleteID:   athleteID,
			ExternalID:  "summary-run-1",
			Sport:       "running",
			SportFamily: "run",
			StartTime:   time.Now().UTC().AddDate(0, 0, -2),
			DurationSec: 2400,
			DistanceM:   &distanceM,
			AvgHR:       &avgHR,
			Raw:         []byte(`{}`),
		})
		r.NoError(err)

		sleepScore := 82
		hrv := 64
		_, err = repo.UpsertDailyHealth(ctx, entities.DailyHealth{
			AthleteID:  athleteID,
			Day:        entities.Date(time.Now().UTC()),
			SleepScore: &sleepScore,
			HRVMS:      &hrv,
			Raw:        []byte(`{}`),
		})
		r.NoError(err)

		var capturedPrompt, capturedContext string
		llm.EXPECT().Complete(gomock.Any(), gomock.Any(), gomock.Any()).
			DoAndReturn(func(_ context.Context, req coach.CompletionRequest, _ func(string)) (*coach.CompletionResult, error) {
				capturedPrompt = req.SystemPrompt
				capturedContext = req.Messages[0].Content
				return &coach.CompletionResult{Content: "**Verdict**: On track — solid week."}, nil
			})

		// when
		summary, err := svc.GenerateSummary(ctx, athleteID, 7)

		// then
		r.NoError(err)
		r.Equal(7, summary.Days)
		r.Contains(summary.Content, "On track")
		r.Contains(capturedPrompt, "Verdict")
		r.Contains(capturedPrompt, "last 7 days")
		r.Contains(capturedContext, goal.TargetValue)
		r.Contains(capturedContext, `"sport":"running"`)
		r.Contains(capturedContext, `"hrvMs":64`)
	})

	t.Run("validates the window", func(t *testing.T) {
		r := require.New(t)

		// given
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, _, athleteID := newCoach(t, llm)

		// when / then
		_, err := svc.GenerateSummary(context.Background(), athleteID, 0)
		r.ErrorContains(err, "between 1 and 90")

		_, err = svc.GenerateSummary(context.Background(), athleteID, 91)
		r.ErrorContains(err, "between 1 and 90")
	})

	t.Run("rejects empty LLM responses", func(t *testing.T) {
		r := require.New(t)

		// given
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, _, athleteID := newCoach(t, llm)
		llm.EXPECT().Complete(gomock.Any(), gomock.Any(), gomock.Any()).
			Return(&coach.CompletionResult{}, nil)

		// when / then
		_, err := svc.GenerateSummary(context.Background(), athleteID, 7)
		r.ErrorContains(err, "empty summary")
	})
}
