// Package dashboard serves the athlete's metric history for the dashboard:
// daily health rows and synced activities over a look-back window.
package dashboard

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/radosny/vcoach/server/internal/entities"
	domainerrors "github.com/radosny/vcoach/server/internal/errors"
	"github.com/radosny/vcoach/server/internal/repository"
)

// DefaultDays is the look-back window when the caller does not specify one.
const DefaultDays = 30

// MaxDays caps the look-back window (data older than the sync backfill
// horizon is not available anyway).
const MaxDays = 90

// Service holds the dashboard dependencies.
type Service struct {
	repo *repository.Repository
}

// New builds a dashboard Service.
func New(repo *repository.Repository) *Service {
	return &Service{repo: repo}
}

// DailyHealth returns the daily health rows for the last days (default 30,
// max 90), oldest first.
func (s *Service) DailyHealth(ctx context.Context, athleteID uuid.UUID, days int) ([]entities.DailyHealth, error) {
	days, err := normalizeDays(days)
	if err != nil {
		return nil, err
	}

	from := entities.Date(time.Now().UTC().AddDate(0, 0, -(days - 1)))
	to := entities.Date(time.Now().UTC())
	rows, err := s.repo.ListDailyHealth(ctx, athleteID, from, to)
	if err != nil {
		return nil, fmt.Errorf("list daily health: %w", err)
	}
	if rows == nil {
		rows = []entities.DailyHealth{}
	}
	return rows, nil
}

// Activities returns the synced activities for the last days (default 30,
// max 90), newest first.
func (s *Service) Activities(ctx context.Context, athleteID uuid.UUID, days int) ([]entities.Activity, error) {
	days, err := normalizeDays(days)
	if err != nil {
		return nil, err
	}

	from := entities.Date(time.Now().UTC().AddDate(0, 0, -(days - 1)))
	to := entities.Date(time.Now().UTC())
	activities, err := s.repo.ListActivities(ctx, athleteID, from, to)
	if err != nil {
		return nil, fmt.Errorf("list activities: %w", err)
	}
	if activities == nil {
		activities = []entities.Activity{}
	}
	return activities, nil
}

func normalizeDays(days int) (int, error) {
	if days == 0 {
		return DefaultDays, nil
	}
	if days < 1 || days > MaxDays {
		return 0, domainerrors.NewValidationError("days must be between 1 and %d, got %d", MaxDays, days)
	}
	return days, nil
}
