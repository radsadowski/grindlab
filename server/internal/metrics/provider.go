package metrics

import (
	"context"

	"github.com/google/uuid"
)

// Provider is the boundary between source-specific APIs and GrindLab's
// normalized domain data. Every adapter returns canonical metrics and carries
// provider-authenticated identity through every operation.
type Provider interface {
	Spec() Spec
	BeginOAuth(ctx context.Context, athleteID uuid.UUID, returnURL string) (OAuthSession, error)
	CompleteOAuth(ctx context.Context, state string) (Connection, error)
	Revoke(ctx context.Context, connection Connection) error
	Sync(ctx context.Context, connection Connection, window SyncWindow) (SyncBatch, error)
	HandleWebhook(ctx context.Context, delivery Delivery) (Acknowledgement, error)
}
