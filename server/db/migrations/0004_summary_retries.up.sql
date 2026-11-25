ALTER TABLE summary_tasks
    ADD COLUMN attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN next_attempt_at TIMESTAMPTZ;

-- Failed tasks are retried with backoff until they succeed; next_attempt_at
-- gates when a failed task becomes claimable again.
CREATE INDEX summary_tasks_due ON summary_tasks (status, next_attempt_at)
    WHERE status IN ('pending', 'failed');
