-- Identity and trial entitlements for Cognito-authenticated athletes.
CREATE TABLE accounts (
    athlete_id UUID PRIMARY KEY REFERENCES athletes(id),
    cognito_subject TEXT NOT NULL,
    normalized_email TEXT NOT NULL,
    email_verified_at TIMESTAMPTZ NOT NULL,
    trial_started_at TIMESTAMPTZ NOT NULL,
    trial_ends_at TIMESTAMPTZ NOT NULL,
    entitlement TEXT NOT NULL CHECK (entitlement IN ('trialing', 'active', 'past_due', 'grace', 'expired', 'suspended')),
    locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'pl')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT accounts_trial_dates CHECK (trial_ends_at > trial_started_at),
    CONSTRAINT accounts_trial_dates_week CHECK (trial_ends_at = trial_started_at + interval '7 days'),
    CONSTRAINT accounts_unique_cognito_subject UNIQUE (cognito_subject),
    CONSTRAINT accounts_unique_normalized_email UNIQUE (normalized_email)
);

CREATE INDEX accounts_email_verified_at ON accounts (normalized_email, email_verified_at);
CREATE INDEX accounts_trial_ends_at ON accounts (trial_ends_at);
