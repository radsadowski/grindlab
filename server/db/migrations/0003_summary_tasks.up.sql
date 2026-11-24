CREATE TABLE summary_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    days INT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'running', 'done', 'failed')),
    content TEXT,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX summary_tasks_pending ON summary_tasks (status) WHERE status = 'pending';
CREATE INDEX summary_tasks_athlete ON summary_tasks (athlete_id, created_at DESC);
