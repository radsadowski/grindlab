DROP INDEX IF EXISTS chat_sessions_athlete_id_key;

-- Message consolidation is intentionally not reversed. Dropping the unique
-- index restores the ability to create multiple chats without discarding data.
