package entities

import (
	"time"

	"github.com/google/uuid"
)

type Account struct {
	AthleteID       uuid.UUID `db:"athlete_id" json:"athleteId"`
	CognitoSubject  string    `db:"cognito_subject" json:"-"`
	NormalizedEmail string    `db:"normalized_email" json:"email"`
	EmailVerifiedAt time.Time `db:"email_verified_at" json:"-"`
	TrialStartedAt  time.Time `db:"trial_started_at" json:"trialStartedAt"`
	TrialEndsAt     time.Time `db:"trial_ends_at" json:"trialEndsAt"`
	Entitlement     string    `db:"entitlement" json:"entitlement"`
	Locale          string    `db:"locale" json:"locale"`
	CreatedAt       time.Time `db:"created_at" json:"createdAt"`
	UpdatedAt       time.Time `db:"updated_at" json:"updatedAt"`
}

const (
	EntitlementTrialing  = "trialing"
	EntitlementActive    = "active"
	EntitlementPastDue   = "past_due"
	EntitlementGrace     = "grace"
	EntitlementExpired   = "expired"
	EntitlementSuspended = "suspended"
)

const (
	LocaleEnglish = "en"
	LocalePolish  = "pl"
)
