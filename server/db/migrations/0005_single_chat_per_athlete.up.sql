-- Enforce one canonical chat per athlete without consolidating or deleting
-- existing message/session history. Legacy duplicate rows must be reviewed
-- before this constraint can be applied; they are not rewritten by migration.
CREATE UNIQUE INDEX chat_sessions_athlete_id_key ON chat_sessions (athlete_id);
