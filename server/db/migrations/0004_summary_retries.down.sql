DROP INDEX summary_tasks_due;
ALTER TABLE summary_tasks
    DROP COLUMN attempts,
    DROP COLUMN next_attempt_at;
