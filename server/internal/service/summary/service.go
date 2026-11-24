// Package summary implements the asynchronous dashboard summary tasks:
// clients submit a task, a background worker calls the LLM and stores the
// result, and clients poll the task until it is done or failed.
package summary

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/radosny/vcoach/server/internal/entities"
	domainerrors "github.com/radosny/vcoach/server/internal/errors"
	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/service/coach"
)

// PollInterval is how often the worker looks for pending tasks.
const PollInterval = 2 * time.Second

// MaxTaskDuration caps one task's LLM generation.
const MaxTaskDuration = 6 * time.Minute

// Service implements the summary task lifecycle.
type Service struct {
	repo  *repository.Repository
	coach *coach.Service
	log   *slog.Logger
}

// New builds a summary Service.
func New(repo *repository.Repository, coachService *coach.Service, log *slog.Logger) *Service {
	return &Service{repo: repo, coach: coachService, log: log}
}

// Submit creates a pending summary task and returns it; the worker picks it
// up asynchronously.
func (s *Service) Submit(ctx context.Context, athleteID uuid.UUID, days int) (entities.SummaryTask, error) {
	if days < 1 || days > coach.MaxSummaryDays {
		return entities.SummaryTask{}, domainerrors.NewValidationError("days must be between 1 and %d, got %d", coach.MaxSummaryDays, days)
	}

	const q = `
		INSERT INTO summary_tasks (athlete_id, days)
		VALUES ($1, $2)
		RETURNING id, athlete_id, days, status, content, error, created_at, completed_at`

	var task entities.SummaryTask
	if err := s.repo.DB().GetContext(ctx, &task, q, athleteID, days); err != nil {
		return entities.SummaryTask{}, fmt.Errorf("insert summary task: %w", err)
	}
	s.log.Info("summary task submitted", "taskId", task.ID, "days", days)
	return task, nil
}

// Get returns one task scoped to the athlete.
func (s *Service) Get(ctx context.Context, athleteID, taskID uuid.UUID) (entities.SummaryTask, error) {
	const q = `SELECT id, athlete_id, days, status, content, error, created_at, completed_at
		FROM summary_tasks WHERE athlete_id = $1 AND id = $2`

	var task entities.SummaryTask
	if err := s.repo.DB().GetContext(ctx, &task, q, athleteID, taskID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return entities.SummaryTask{}, domainerrors.NewNotFoundError("summary task %s not found", taskID)
		}
		return entities.SummaryTask{}, fmt.Errorf("get summary task: %w", err)
	}
	return task, nil
}

// List returns the athlete's summary tasks, newest first.
func (s *Service) List(ctx context.Context, athleteID uuid.UUID) ([]entities.SummaryTask, error) {
	const q = `SELECT id, athlete_id, days, status, content, error, created_at, completed_at
		FROM summary_tasks WHERE athlete_id = $1 ORDER BY created_at DESC LIMIT 50`

	var tasks []entities.SummaryTask
	if err := s.repo.DB().SelectContext(ctx, &tasks, q, athleteID); err != nil {
		return nil, fmt.Errorf("list summary tasks: %w", err)
	}
	if tasks == nil {
		tasks = []entities.SummaryTask{}
	}
	return tasks, nil
}

// Run is the background worker: it claims pending tasks and generates their
// summaries until the context is cancelled. Tasks left "running" by a
// previous crash are re-queued at startup.
func (s *Service) Run(ctx context.Context) {
	s.RequeueStale(ctx)
	s.log.Info("summary worker started")
	defer s.log.Info("summary worker stopped")

	ticker := time.NewTicker(PollInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.ProcessOnce(ctx)
		}
	}
}

// ProcessOnce claims the oldest pending task, if any, and generates it.
// Exported so tests can drive single iterations.
func (s *Service) ProcessOnce(ctx context.Context) {
	claimCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	claimed, err := s.claimNext(claimCtx)
	cancel()
	if err != nil {
		s.log.Error("claim summary task", "error", err)
		return
	}
	if claimed == nil {
		return
	}
	task := *claimed

	taskCtx, taskCancel := context.WithTimeout(context.WithoutCancel(ctx), MaxTaskDuration)
	defer taskCancel()

	started := time.Now()
	s.log.Info("summary task claimed", "taskId", task.ID, "days", task.Days)
	summary, err := s.coach.GenerateSummary(taskCtx, task.AthleteID, task.Days)
	if err != nil {
		s.log.Warn("summary task generation failed", "taskId", task.ID, "days", task.Days, "error", err, "duration", time.Since(started).Round(time.Second))
		s.failTask(ctx, task.ID, err)
		return
	}
	s.log.Info("summary task completed", "taskId", task.ID, "days", task.Days, "duration", time.Since(started).Round(time.Second))
	s.completeTask(ctx, task.ID, summary.Content)
}

// claimNext atomically moves the oldest pending task to "running".
func (s *Service) claimNext(ctx context.Context) (*entities.SummaryTask, error) {
	const q = `
		UPDATE summary_tasks SET status = 'running'
		WHERE id = (
			SELECT id FROM summary_tasks WHERE status = 'pending'
			ORDER BY created_at LIMIT 1
			FOR UPDATE SKIP LOCKED
		)
		RETURNING id, athlete_id, days, status, content, error, created_at, completed_at`

	var task entities.SummaryTask
	err := s.repo.DB().GetContext(ctx, &task, q)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &task, nil
}

func (s *Service) completeTask(ctx context.Context, taskID uuid.UUID, content string) {
	const q = `UPDATE summary_tasks SET status = 'done', content = $2, completed_at = now() WHERE id = $1`
	if _, err := s.repo.DB().ExecContext(ctx, q, taskID, content); err != nil {
		s.log.Error("complete summary task", "taskId", taskID, "error", err)
	}
}

func (s *Service) failTask(ctx context.Context, taskID uuid.UUID, taskErr error) {
	s.log.Warn("summary task failed", "taskId", taskID, "error", taskErr)
	const q = `UPDATE summary_tasks SET status = 'failed', error = $2, completed_at = now() WHERE id = $1`
	if _, err := s.repo.DB().ExecContext(ctx, q, taskID, taskErr.Error()); err != nil {
		s.log.Error("fail summary task", "taskId", taskID, "error", err)
	}
}

// RequeueStale returns tasks stuck in "running" (from a crashed process) to
// the pending queue.
func (s *Service) RequeueStale(ctx context.Context) {
	const q = `UPDATE summary_tasks SET status = 'pending' WHERE status = 'running'`
	res, err := s.repo.DB().ExecContext(ctx, q)
	if err != nil {
		s.log.Error("requeue stale summary tasks", "error", err)
		return
	}
	if requeued, err := res.RowsAffected(); err == nil && requeued > 0 {
		s.log.Info("requeued stale summary tasks from previous run", "count", requeued)
	}
}
