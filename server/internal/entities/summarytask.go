package entities

import (
	"time"

	"github.com/google/uuid"
)

// SummaryTaskStatus is the lifecycle state of a dashboard summary task.
type SummaryTaskStatus string

const (
	SummaryTaskPending SummaryTaskStatus = "pending"
	SummaryTaskRunning SummaryTaskStatus = "running"
	SummaryTaskDone    SummaryTaskStatus = "done"
	SummaryTaskFailed  SummaryTaskStatus = "failed"
)

// SummaryTask is one on-demand dashboard summary generation job. The LLM
// call runs in a background worker; clients poll until done. Failed tasks
// are retried with backoff until they succeed.
type SummaryTask struct {
	ID            uuid.UUID         `db:"id" json:"id"`
	AthleteID     uuid.UUID         `db:"athlete_id" json:"athleteId"`
	Days          int               `db:"days" json:"days"`
	Status        SummaryTaskStatus `db:"status" json:"status"`
	Content       *string           `db:"content" json:"content,omitempty"`
	Error         *string           `db:"error" json:"error,omitempty"`
	Attempts      int               `db:"attempts" json:"attempts"`
	NextAttemptAt *time.Time        `db:"next_attempt_at" json:"nextAttemptAt,omitempty"`
	CreatedAt     time.Time         `db:"created_at" json:"createdAt"`
	CompletedAt   *time.Time        `db:"completed_at" json:"completedAt,omitempty"`
}
