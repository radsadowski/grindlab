package summary_test

import (
	"context"
	"io"
	"log/slog"
	"testing"

	"github.com/stretchr/testify/require"
	"go.uber.org/mock/gomock"

	"github.com/radosny/vcoach/server/internal/entities"
	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/service/coach"
	"github.com/radosny/vcoach/server/internal/service/coach/mock"
	"github.com/radosny/vcoach/server/internal/service/goals"
	"github.com/radosny/vcoach/server/internal/service/plans"
	profilesvc "github.com/radosny/vcoach/server/internal/service/profile"
	"github.com/radosny/vcoach/server/internal/service/summary"
	"github.com/radosny/vcoach/server/internal/testing/database"
)

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func newSummary(t *testing.T, llm coach.LLMClient) (*summary.Service, *repository.Repository) {
	t.Helper()
	db := database.SetupDB(t)
	repo := repository.New(db)
	log := discardLogger()
	coachSvc := coach.New(coach.Dependencies{
		Repo:    repo,
		Log:     log,
		LLM:     llm,
		Goals:   goals.New(repo),
		Plans:   plans.New(repo),
		Profile: profilesvc.New(repo, log),
	})
	return summary.New(repo, coachSvc, log), repo
}

func TestService(t *testing.T) {
	t.Parallel()
	ctx := context.Background()

	t.Run("submit then worker completes the task", func(t *testing.T) {
		r := require.New(t)

		// given
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, repo := newSummary(t, llm)
		athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
		r.NoError(err)

		llm.EXPECT().Complete(gomock.Any(), gomock.Any(), gomock.Any()).
			Return(&coach.CompletionResult{Content: "**Verdict**: On track."}, nil)

		// when: submit, then the worker processes it
		task, err := svc.Submit(ctx, athleteID, 7)
		r.NoError(err)
		r.Equal(entities.SummaryTaskPending, task.Status)
		r.Nil(task.Content)

		svc.ProcessOnce(ctx)

		// then
		stored, err := svc.Get(ctx, athleteID, task.ID)
		r.NoError(err)
		r.Equal(entities.SummaryTaskDone, stored.Status)
		r.NotNil(stored.Content)
		r.Contains(*stored.Content, "On track")
		r.NotNil(stored.CompletedAt)
	})

	t.Run("worker failure marks the task failed with the error", func(t *testing.T) {
		r := require.New(t)

		// given
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, repo := newSummary(t, llm)
		athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
		r.NoError(err)

		llm.EXPECT().Complete(gomock.Any(), gomock.Any(), gomock.Any()).
			Return(nil, context.DeadlineExceeded)

		task, err := svc.Submit(ctx, athleteID, 30)
		r.NoError(err)

		// when
		svc.ProcessOnce(ctx)

		// then
		stored, err := svc.Get(ctx, athleteID, task.ID)
		r.NoError(err)
		r.Equal(entities.SummaryTaskFailed, stored.Status)
		r.NotNil(stored.Error)
	})

	t.Run("stale running tasks are requeued", func(t *testing.T) {
		r := require.New(t)

		// given: a task stuck in running (simulating a crash)
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, repo := newSummary(t, llm)
		athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
		r.NoError(err)

		task, err := svc.Submit(ctx, athleteID, 7)
		r.NoError(err)
		_, err = repo.DB().ExecContext(ctx,
			`UPDATE summary_tasks SET status = 'running' WHERE id = $1`, task.ID)
		r.NoError(err)

		llm.EXPECT().Complete(gomock.Any(), gomock.Any(), gomock.Any()).
			Return(&coach.CompletionResult{Content: "recovered summary"}, nil)

		// when: requeue runs as part of the worker start, then the task is processed
		svc.RequeueStale(ctx)
		svc.ProcessOnce(ctx)

		// then
		stored, err := svc.Get(ctx, athleteID, task.ID)
		r.NoError(err)
		r.Equal(entities.SummaryTaskDone, stored.Status)
	})

	t.Run("validates the window and scopes by athlete", func(t *testing.T) {
		r := require.New(t)

		// given
		ctrl := gomock.NewController(t)
		llm := mock.NewMockLLMClient(ctrl)
		svc, repo := newSummary(t, llm)
		athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
		r.NoError(err)

		// when / then: validation
		_, err = svc.Submit(ctx, athleteID, 0)
		r.ErrorContains(err, "between 1 and 90")

		// when: list is empty
		tasks, err := svc.List(ctx, athleteID)
		r.NoError(err)
		r.Empty(tasks)
	})
}
