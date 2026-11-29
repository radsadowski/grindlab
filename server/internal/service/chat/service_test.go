package chat_test

import (
	"context"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/db/migrations"
	"github.com/radosny/vcoach/server/internal/repository"
	"github.com/radosny/vcoach/server/internal/service/chat"
	"github.com/radosny/vcoach/server/internal/testing/database"
)

func TestCreateSessionReturnsCanonicalChat(t *testing.T) {
	t.Parallel()
	r := require.New(t)
	db := database.SetupDB(t)
	repo := repository.New(db)
	svc := chat.New(repo)
	ctx := context.Background()
	athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
	r.NoError(err)

	first, err := svc.CreateSession(ctx, athleteID, "Original title")
	r.NoError(err)
	second, err := svc.CreateSession(ctx, athleteID, "Another title")
	r.NoError(err)

	r.Equal(first.ID, second.ID)
	r.Equal("Original title", second.Title)
	sessions, err := svc.ListSessions(ctx, athleteID)
	r.NoError(err)
	r.Len(sessions, 1)
}

func TestCreateSessionIsConcurrentSafe(t *testing.T) {
	t.Parallel()
	r := require.New(t)
	db := database.SetupDB(t)
	repo := repository.New(db)
	svc := chat.New(repo)
	ctx := context.Background()
	athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
	r.NoError(err)

	const callers = 8
	type result struct {
		id  uuid.UUID
		err error
	}
	results := make(chan result, callers)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for range callers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			session, err := svc.CreateSession(ctx, athleteID, "Concurrent chat")
			results <- result{id: session.ID, err: err}
		}()
	}
	close(start)
	wg.Wait()
	close(results)

	var canonicalID uuid.UUID
	for result := range results {
		r.NoError(result.err)
		if canonicalID == uuid.Nil {
			canonicalID = result.id
		}
		r.Equal(canonicalID, result.id)
	}
	sessions, err := svc.ListSessions(ctx, athleteID)
	r.NoError(err)
	r.Len(sessions, 1)
}

func TestSingleChatMigrationRejectsLegacyDuplicatesWithoutDeletingHistory(t *testing.T) {
	t.Parallel()
	r := require.New(t)
	db := database.SetupDB(t)
	repo := repository.New(db)
	ctx := context.Background()
	athleteID, err := repo.GetOrCreateDefaultAthlete(ctx)
	r.NoError(err)

	_, err = db.ExecContext(ctx, `DROP INDEX IF EXISTS chat_sessions_athlete_id_key`)
	r.NoError(err)
	olderID, latestID := uuid.New(), uuid.New()
	_, err = db.ExecContext(ctx, `
		INSERT INTO chat_sessions (id, athlete_id, title, created_at, updated_at)
		VALUES
			($1, $3, 'Earlier conversation', now() - interval '3 days', now() - interval '3 days'),
			($2, $3, 'Current conversation', now() - interval '2 days', now() - interval '1 hour')
	`, olderID, latestID, athleteID)
	r.NoError(err)
	_, err = db.ExecContext(ctx, `
		INSERT INTO chat_messages (chat_session_id, athlete_id, role, content, created_at)
		VALUES
			($1, $3, 'user', 'history from the earlier chat', now() - interval '2 days'),
			($2, $3, 'assistant', 'history from the current chat', now() - interval '1 hour')
	`, olderID, latestID, athleteID)
	r.NoError(err)

	migration, err := migrations.FS.ReadFile("0005_single_chat_per_athlete.up.sql")
	r.NoError(err)
	_, err = db.ExecContext(ctx, string(migration))
	r.Error(err)

	sessions, err := repo.ListChatSessions(ctx, athleteID)
	r.NoError(err)
	r.Len(sessions, 2)

	olderMessages, err := repo.ListChatMessages(ctx, athleteID, olderID)
	r.NoError(err)
	r.Len(olderMessages, 1)
	r.Equal("history from the earlier chat", olderMessages[0].Content)

	latestMessages, err := repo.ListChatMessages(ctx, athleteID, latestID)
	r.NoError(err)
	r.Len(latestMessages, 1)
	r.Equal("history from the current chat", latestMessages[0].Content)
}
