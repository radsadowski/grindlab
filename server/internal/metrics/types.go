// Package metrics defines the provider-neutral integration boundary. Adapter
// inputs are validated here so provider payloads cannot quietly become trusted
// coaching data without satisfying explicit units and identity requirements.
package metrics

import (
	"fmt"
	"time"

	"github.com/google/uuid"
)

// MetricKind identifies a measurement independent from its source provider.
type MetricKind string

const (
	MetricWorkout     MetricKind = "workout"
	MetricHRV         MetricKind = "hrv"
	MetricSleepHours  MetricKind = "sleep_hours"
	MetricSleepScore  MetricKind = "sleep_score"
	MetricBodyBattery MetricKind = "body_battery"
)

var metricUnits = map[MetricKind]Unit{
	MetricHRV:         UnitMilliseconds,
	MetricSleepHours:  UnitHours,
	MetricSleepScore:  UnitScore,
	MetricBodyBattery: UnitScore,
}

// Unit is the canonical unit for a measurement.
type Unit string

const (
	UnitMilliseconds Unit = "ms"
	UnitHours        Unit = "h"
	UnitScore        Unit = "score"
	UnitBPM          Unit = "bpm"
	UnitMeters       Unit = "m"
	UnitSeconds      Unit = "s"
	UnitKilograms    Unit = "kg"
	UnitCount        Unit = "count"
)

// Sport identifies a planned or completed workout using GrindLab's domain terms,
// not the provider's localized activity label.
type Sport string

const (
	SportRun      Sport = "run"
	SportBike     Sport = "bike"
	SportSwim     Sport = "swim"
	SportStrength Sport = "strength"
	SportHYROX    Sport = "hyrox"
	SportClimb    Sport = "climb"
	SportOther    Sport = "other"
)

var supportedSports = map[Sport]struct{}{
	SportRun: {}, SportBike: {}, SportSwim: {}, SportStrength: {}, SportHYROX: {}, SportClimb: {}, SportOther: {},
}

// DeliveryMode describes how a provider can deliver historical and fresh data.
type DeliveryMode string

const (
	DeliveryPull     DeliveryMode = "pull"
	DeliveryPush     DeliveryMode = "push"
	DeliveryPushPull DeliveryMode = "push_pull"
)

// Capabilities declares what a provider can supply. Missing capabilities are
// explicit limitations; they never imply healthy default measurements.
type Capabilities struct {
	Metrics []MetricKind
	Sports  []Sport
}

// Spec identifies an adapter and the data it can offer.
type Spec struct {
	Name           string
	Version        string
	HistoricalDays int
	Delivery       DeliveryMode
	Capabilities   Capabilities
}

// OAuthSession is a single-use, state-bound provider authorization flow.
type OAuthSession struct {
	State string
}

// Connection links a provider's subject identity to exactly one internal athlete.
type Connection struct {
	ID             uuid.UUID
	AthleteID      uuid.UUID
	Provider       string
	ProviderUserID string
}

// SyncWindow bounds a historical or incremental provider read. From must be
// before To. Providers must ignore outside records rather than silently extend it.
type SyncWindow struct {
	From time.Time
	To   time.Time
}

// Workout is a canonical activity populated from whichever provider supplies it.
type Workout struct {
	ExternalID     string
	Sport          Sport
	StartedAt      time.Time
	Duration       time.Duration
	DistanceMeters *float64
	AverageHR      *int
}

// Record is a normalized provider record with source-stable identity and units.
type Record struct {
	ExternalID string
	Metric     MetricKind
	Unit       Unit
	// Nil means the provider has no measurement; it does not mean zero.
	Value      *float64
	ObservedAt time.Time
	Workout    *Workout
}

// Validate rejects missing identity, unknown metrics and incorrect units so
// callers never treat input differing only by provider shape as compatible data.
func (r Record) Validate() error {
	if r.ExternalID == "" {
		return fmt.Errorf("metrics: external id is required")
	}
	if r.ObservedAt.IsZero() {
		return fmt.Errorf("metrics: observation time is required for %q", r.ExternalID)
	}
	if r.Metric == MetricWorkout {
		if r.Workout == nil || r.Workout.ExternalID == "" || r.Workout.StartedAt.IsZero() {
			return fmt.Errorf("metrics: invalid workout %q", r.ExternalID)
		}
		if _, ok := supportedSports[r.Workout.Sport]; !ok {
			return fmt.Errorf("metrics: unsupported sport %q", r.Workout.Sport)
		}
		if r.Workout.Duration <= 0 {
			return fmt.Errorf("metrics: workout duration must be positive for %q", r.ExternalID)
		}
		if r.Workout.DistanceMeters != nil && *r.Workout.DistanceMeters < 0 {
			return fmt.Errorf("metrics: workout distance must not be negative for %q", r.ExternalID)
		}
		return nil
	}
	if r.Workout != nil {
		return fmt.Errorf("metrics: non-workout record %q contains workout payload", r.ExternalID)
	}
	expected, ok := metricUnits[r.Metric]
	if !ok {
		return fmt.Errorf("metrics: unsupported metric %q", r.Metric)
	}
	if r.Unit != expected {
		return fmt.Errorf("metrics: metric %q requires unit %q, got %q", r.Metric, expected, r.Unit)
	}
	return nil
}

// Available reports whether a measurement exists. A present zero value is real;
// nil denotes missing data and must not be substituted with a healthy default.
func (r Record) Available() bool {
	return r.Value != nil
}

// SyncBatch is a bounded page of canonical metrics and its continuation cursor.
type SyncBatch struct {
	Records    []Record
	NextCursor string
}

// Delivery identifies one provider notification independently of its transport.
type Delivery struct {
	EventID string
	Token   string
}

// Acknowledgement is the receipt for one accepted provider event.
type Acknowledgement struct {
	EventID string
	Records []Record
}
