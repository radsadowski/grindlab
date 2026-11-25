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
const MaxTaskDuration = 12 * time.Minute

// Retry backoff: exponential from RetryBaseDelay, capped at RetryMaxDelay.
// A failed task is re-attempted until it succeeds.
const (
	RetryBaseDelay = 30 * time.Second
	RetryMaxDelay  = 30 * time.Minute
)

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
// up asynchronously. At most one task is in flight per athlete: submitting
// while a task is pending or running returns that task instead of creating
// a duplicate.
func (s *Service) Submit(ctx context.Context, athleteID uuid.UUID, days int) (entities.SummaryTask, error) {
	if days < 1 || days > coach.MaxSummaryDays {
		return entities.SummaryTask{}, domainerrors.NewValidationError("days must be between 1 and %d, got %d", coach.MaxSummaryDays, days)
	}

	// One in-flight task per athlete: return the existing one, if any.
	if existing, err := s.inFlight(ctx, athleteID); err != nil {
		return entities.SummaryTask{}, err
	} else if existing != nil {
		s.log.Info("summary task already in flight", "taskId", existing.ID, "days", existing.Days, "status", existing.Status)
		return *existing, nil
	}

	const q = `
		INSERT INTO summary_tasks (athlete_id, days)
		VALUES ($1, $2)
		RETURNING id, athlete_id, days, status, content, error, attempts, next_attempt_at, created_at, completed_at`

	var task entities.SummaryTask
	if err := s.repo.DB().GetContext(ctx, &task, q, athleteID, days); err != nil {
		return entities.SummaryTask{}, fmt.Errorf("insert summary task: %w", err)
	}
	s.log.Info("summary task submitted", "taskId", task.ID, "days", days)
	return task, nil
}

// inFlight returns the athlete's pending or running task, or nil.
func (s *Service) inFlight(ctx context.Context, athleteID uuid.UUID) (*entities.SummaryTask, error) {
	const q = `SELECT id, athlete_id, days, status, content, error, attempts, next_attempt_at, created_at, completed_at
		FROM summary_tasks
		WHERE athlete_id = $1 AND status IN ('pending', 'running', 'failed')
		ORDER BY created_at
		LIMIT 1`

	var task entities.SummaryTask
	err := s.repo.DB().GetContext(ctx, &task, q, athleteID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find in-flight summary task: %w", err)
	}
	return &task, nil
}

// Get returns one task scoped to the athlete.
func (s *Service) Get(ctx context.Context, athleteID, taskID uuid.UUID) (entities.SummaryTask, error) {
	const q = `SELECT id, athlete_id, days, status, content, error, attempts, next_attempt_at, created_at, completed_at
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
	const q = `SELECT id, athlete_id, days, status, content, error, attempts, next_attempt_at, created_at, completed_at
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
		s.failTask(ctx, task, err)
		return
	}
	s.log.Info("summary task completed", "taskId", task.ID, "days", task.Days, "duration", time.Since(started).Round(time.Second))
	s.completeTask(ctx, task.ID, summary.Content)
}

// claimNext atomically moves the oldest pending task to "running".
func (s *Service) claimNext(ctx context.Context) (*entities.SummaryTask, error) {
	const q = `
		UPDATE summary_tasks SET status = 'running', next_attempt_at = NULL
		WHERE id = (
			SELECT id FROM summary_tasks
			WHERE status IN ('pending', 'failed')
			  AND (next_attempt_at IS NULL OR next_attempt_at <= now())
			ORDER BY created_at LIMIT 1
			FOR UPDATE SKIP LOCKED
		)
		RETURNING id, athlete_id, days, status, content, error, attempts, next_attempt_at, created_at, completed_at`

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

// failTask records the failure and schedules the next attempt with
// exponential backoff — failed tasks retry until they succeed.
func (s *Service) failTask(ctx context.Context, task entities.SummaryTask, taskErr error) {
	nextAttempt := time.Now().Add(retryDelay(task.Attempts + 1))
	s.log.Warn("summary task failed, retry scheduled",
		"taskId", task.ID, "attempt", task.Attempts+1,
		"nextAttemptIn", time.Until(nextAttempt).Round(time.Second),
		"error", taskErr)

	const q = `UPDATE summary_tasks
		SET status = 'failed', error = $2, attempts = attempts + 1, next_attempt_at = $3
		WHERE id = $1`
	if _, err := s.repo.DB().ExecContext(ctx, q, task.ID, taskErr.Error(), nextAttempt); err != nil {
		s.log.Error("schedule summary task retry", "taskId", task.ID, "error", err)
	}
}

// retryDelay returns the wait before attempt N: 30s, 1m, 2m, 4m ... capped
// at 30 minutes.
func retryDelay(attempt int) time.Duration {
	delay := RetryBaseDelay
	for i := 1; i < attempt; i++ {
		delay *= 2
		if delay >= RetryMaxDelay {
			return RetryMaxDelay
		}
	}
	return delay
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
