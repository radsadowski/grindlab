package metrics_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/internal/metrics"
)

func TestProviderContractWorksForDifferentShapes(t *testing.T) {
	t.Parallel()
	providers := []metrics.Provider{
		&numericSource{ProviderName: "numbers-push"},
		&documentSource{ProviderName: "documents-pull"},
	}

	registry, err := metrics.NewRegistry(providers...)
	require.NoError(t, err)

	for _, provider := range providers {
		provider := provider
		t.Run(provider.Spec().Name, func(t *testing.T) {
			r := require.New(t)
			athleteID := uuid.New()
			ctx := context.Background()

			session, err := provider.BeginOAuth(ctx, athleteID, "https://grindlab.pro/oauth/callback")
			r.NoError(err)
			r.NotEmpty(session.State)

			connection, err := provider.CompleteOAuth(ctx, session.State)
			r.NoError(err)
			r.Equal(athleteID, connection.AthleteID)

			batch, err := provider.Sync(ctx, connection, metrics.SyncWindow{
				From: time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC),
				To:   time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
			})
			r.NoError(err)
			r.NotEmpty(batch.Records)
			r.NotEmpty(batch.NextCursor)
			for _, record := range batch.Records {
				r.NoError(record.Validate())
			}

			ack, err := provider.HandleWebhook(ctx, metrics.Delivery{
				EventID: "event-1",
				Token:   "signed-test-token",
			})
			r.NoError(err)
			r.Equal("event-1", ack.EventID)

			r.NoError(provider.Revoke(ctx, connection))

			registered, ok := registry.Provider(provider.Spec().Name)
			r.True(ok)
			r.Equal(provider.Spec().Name, registered.Spec().Name)
		})
	}
}

func TestOAuthStateCannotBeReused(t *testing.T) {
	t.Parallel()
	provider := &numericSource{ProviderName: "oauth-boundary"}
	ctx := context.Background()
	athleteID := uuid.New()

	session, err := provider.BeginOAuth(ctx, athleteID, "https://grindlab.pro/oauth/callback")
	require.NoError(t, err)
	_, err = provider.CompleteOAuth(ctx, session.State)
	require.NoError(t, err)
	_, err = provider.CompleteOAuth(ctx, session.State)
	require.Error(t, err)
}

func TestRegistryRejectsDuplicateProviderNames(t *testing.T) {
	t.Parallel()
	provider := &numericSource{ProviderName: "duplicate"}

	_, err := metrics.NewRegistry(provider, provider)
	require.Error(t, err)
}

func TestProvidersRejectInvalidSyncWindows(t *testing.T) {
	t.Parallel()
	provider := &documentSource{ProviderName: "window-boundary"}
	window := metrics.SyncWindow{
		From: time.Date(2026, 11, 2, 0, 0, 0, 0, time.UTC),
		To:   time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
	}

	_, err := provider.Sync(context.Background(), metrics.Connection{}, window)
	require.Error(t, err)
}

func TestWebhookRequiresEventID(t *testing.T) {
	t.Parallel()
	provider := &numericSource{ProviderName: "webhook-boundary"}

	_, err := provider.HandleWebhook(context.Background(), metrics.Delivery{Token: "signed-test-token"})
	require.Error(t, err)
}

type numericSource struct {
	ProviderName string
	athleteID    uuid.UUID
	used         bool
}

func (p *numericSource) Spec() metrics.Spec {
	return metrics.Spec{Name: p.ProviderName, Version: "1", HistoricalDays: 30}
}

func (p *numericSource) BeginOAuth(_ context.Context, athleteID uuid.UUID, _ string) (metrics.OAuthSession, error) {
	if athleteID == uuid.Nil {
		return metrics.OAuthSession{}, errors.New("athlete is required")
	}
	p.athleteID = athleteID
	return metrics.OAuthSession{State: p.ProviderName + "-state"}, nil
}

func (p *numericSource) CompleteOAuth(_ context.Context, state string) (metrics.Connection, error) {
	if p.used || state != p.ProviderName+"-state" || p.athleteID == uuid.Nil {
		return metrics.Connection{}, errors.New("invalid oauth state")
	}
	p.used = true
	return metrics.Connection{AthleteID: p.athleteID, Provider: p.ProviderName, ProviderUserID: "source-user-1"}, nil
}

func (p *numericSource) Revoke(_ context.Context, connection metrics.Connection) error {
	if connection.ProviderUserID != "source-user-1" {
		return errors.New("connection not found")
	}
	return nil
}

func (p *numericSource) Sync(_ context.Context, _ metrics.Connection, window metrics.SyncWindow) (metrics.SyncBatch, error) {
	if !window.From.Before(window.To) {
		return metrics.SyncBatch{}, errors.New("invalid sync window")
	}
	value := 42.5
	return metrics.SyncBatch{
		Records: []metrics.Record{{
			ExternalID: "measurement-1",
			Metric:     metrics.MetricHRV,
			Unit:       metrics.UnitMilliseconds,
			Value:      &value,
			ObservedAt: window.From.AddDate(0, 0, 15),
		}, {
			ExternalID: "sleep-missing",
			Metric:     metrics.MetricSleepHours,
			Unit:       metrics.UnitHours,
			ObservedAt: window.From.AddDate(0, 0, 16),
		}},
		NextCursor: window.To.Format(time.RFC3339),
	}, nil
}

func (p *numericSource) HandleWebhook(_ context.Context, delivery metrics.Delivery) (metrics.Acknowledgement, error) {
	if delivery.EventID == "" {
		return metrics.Acknowledgement{}, errors.New("missing event id")
	}
	return metrics.Acknowledgement{EventID: delivery.EventID}, nil
}

type documentSource struct {
	ProviderName string
	athleteID    uuid.UUID
	used         bool
}

func (p *documentSource) Spec() metrics.Spec {
	return metrics.Spec{Name: p.ProviderName, Version: "1", HistoricalDays: 7}
}

func (p *documentSource) BeginOAuth(_ context.Context, athleteID uuid.UUID, _ string) (metrics.OAuthSession, error) {
	if athleteID == uuid.Nil {
		return metrics.OAuthSession{}, errors.New("athlete is required")
	}
	p.athleteID = athleteID
	return metrics.OAuthSession{State: p.ProviderName + "-state"}, nil
}

func (p *documentSource) CompleteOAuth(_ context.Context, state string) (metrics.Connection, error) {
	if p.used || state != p.ProviderName+"-state" || p.athleteID == uuid.Nil {
		return metrics.Connection{}, errors.New("invalid oauth state")
	}
	p.used = true
	return metrics.Connection{AthleteID: p.athleteID, Provider: p.ProviderName, ProviderUserID: "document-user"}, nil
}

func (p *documentSource) Revoke(_ context.Context, connection metrics.Connection) error {
	if connection.ProviderUserID != "document-user" {
		return errors.New("connection not found")
	}
	return nil
}

func (p *documentSource) Sync(_ context.Context, _ metrics.Connection, window metrics.SyncWindow) (metrics.SyncBatch, error) {
	if !window.From.Before(window.To) {
		return metrics.SyncBatch{}, errors.New("invalid sync window")
	}
	value := 81.0
	return metrics.SyncBatch{
		Records: []metrics.Record{{
			ExternalID: "sleep-score",
			Metric:     metrics.MetricSleepScore,
			Unit:       metrics.UnitScore,
			Value:      &value,
			ObservedAt: window.From.AddDate(0, 0, 6),
		}},
		NextCursor: window.To.Format(time.RFC3339),
	}, nil
}

func (p *documentSource) HandleWebhook(_ context.Context, delivery metrics.Delivery) (metrics.Acknowledgement, error) {
	if delivery.EventID == "" {
		return metrics.Acknowledgement{}, errors.New("missing event id")
	}
	return metrics.Acknowledgement{EventID: delivery.EventID}, nil
}
