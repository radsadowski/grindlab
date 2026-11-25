package coach

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/radosny/vcoach/server/internal/entities"
	domainerrors "github.com/radosny/vcoach/server/internal/errors"
)

// MaxSummaryDays bounds the summary look-back window.
const MaxSummaryDays = 90

// SummaryResult is the generated dashboard summary.
type SummaryResult struct {
	Content     string    `json:"content"`
	Days        int       `json:"days"`
	GeneratedAt time.Time `json:"generatedAt"`
}

// GenerateSummary produces an on-demand training summary for the last days:
// profile, goals with progress, plan compliance, activities and health
// stats in the window, mixed into an honest "how am I doing" note. It is a
// single LLM call without tools — analysis, not artifact creation.
func (s *Service) GenerateSummary(ctx context.Context, athleteID uuid.UUID, days int) (SummaryResult, error) {
	if days < 1 || days > MaxSummaryDays {
		return SummaryResult{}, domainerrors.NewValidationError("days must be between 1 and %d, got %d", MaxSummaryDays, days)
	}

	contextJSON, err := s.buildSummaryContext(ctx, athleteID, days)
	if err != nil {
		return SummaryResult{}, fmt.Errorf("coach: build summary context: %w", err)
	}

	request := CompletionRequest{
		SystemPrompt: summaryPrompt(days),
		Messages: []Message{{
			Role:    entities.ChatRoleUser,
			Content: contextJSON,
		}},
	}
	result, err := s.deps.LLM.Complete(ctx, request, nil)
	if err != nil {
		return SummaryResult{}, err
	}
	if result.Content == "" {
		return SummaryResult{}, fmt.Errorf("coach: empty summary response")
	}

	return SummaryResult{
		Content:     result.Content,
		Days:        days,
		GeneratedAt: time.Now().UTC(),
	}, nil
}

func summaryPrompt(days int) string {
	return fmt.Sprintf(`You are vcoach, a personal athletic training coach. Generate a training summary report for the athlete covering the last %d days, based ONLY on the JSON context provided.

Format the report as markdown with emojis, exactly this structure:

## 🏃 Training Summary — last %d days

**Verdict: <On track 🟢 | Mixed 🟡 | Pushing too hard 🔴 | Falling behind 🔴>** — one sentence justification grounded in the data.

**📋 Key numbers**

A compact markdown table of the most telling metrics for this window (e.g. sessions, km run, avg sleep, avg HRV, resting HR, body battery). Use an emoji in the header of rows or a trend arrow (📈/📉/➡️) where it helps. Only include metrics you actually have values for.

### 🏋️ Training
Bullets: what was actually done (volume, sports mix, notable sessions) vs. what was planned (compliance).

### 😴 Recovery
Bullets: sleep, HRV, resting HR and body battery — trends and red flags.

### 🎯 Goals
Bullets: progress towards each active goal.

### ⚠️ Watch out for
Numbered list: at most three concrete, data-grounded recommendations or warnings.

Be honest: if recovery is deteriorating while load is high, say "Pushing too hard"; if sessions are missed and volume is low, say "Falling behind". Use the numbers. No fluff, no generic advice that does not follow from the data. Keep it under 300 words.
`, days, days)
}

// buildSummaryContext assembles the compact JSON the LLM summarizes.
func (s *Service) buildSummaryContext(ctx context.Context, athleteID uuid.UUID, days int) (string, error) {
	now := time.Now().UTC()
	from := now.AddDate(0, 0, -(days - 1))
	to := now

	context := map[string]any{
		"asOf": now.Format("2006-01-02"),
		"days": days,
	}

	if athlete, err := s.deps.Profile.Get(ctx, athleteID); err == nil {
		context["athlete"] = map[string]any{
			"birthYear":          athlete.BirthYear,
			"sex":                athlete.Sex,
			"weightKg":           athlete.WeightKg,
			"runningExperience":  athlete.RunningExperience,
			"climbingExperience": athlete.ClimbingExperience,
		}
	}
	if derived, err := s.deps.Profile.GetDerived(ctx, athleteID); err == nil {
		context["derived"] = derived
	}

	// Active goals with progress.
	if goals, err := s.deps.Repo.ListGoals(ctx, athleteID); err == nil {
		var active []any
		for _, goal := range goals {
			if goal.Status != entities.GoalStatusActive {
				continue
			}
			progress, err := s.deps.Goals.GetProgress(ctx, athleteID, goal.ID)
			if err != nil {
				continue
			}
			active = append(active, map[string]any{
				"goal":     goal,
				"progress": progress,
			})
		}
		if active != nil {
			context["goals"] = active
		}
	}

	// Active plan with per-week compliance counts.
	if plans, err := s.deps.Repo.ListPlans(ctx, athleteID); err == nil {
		for _, plan := range plans {
			if plan.Status != entities.PlanStatusActive {
				continue
			}
			full, err := s.deps.Plans.GetPlan(ctx, athleteID, plan.ID)
			if err != nil {
				break
			}
			var weeks []map[string]any
			for _, week := range full.Weeks {
				counts := map[string]int{"completed": 0, "missed": 0, "planned": 0, "skipped": 0}
				for _, session := range week.Sessions {
					counts[string(session.Status)]++
				}
				weeks = append(weeks, map[string]any{
					"weekNumber": week.WeekNumber,
					"startDate":  week.StartDate.String(),
					"focus":      week.Focus,
					"sessions":   counts,
				})
			}
			context["plan"] = map[string]any{
				"title":   plan.Title,
				"version": plan.Version,
				"goalId":  plan.GoalID,
				"weeks":   weeks,
				"note":    "session statuses are as of today; 'planned' includes future sessions",
			}
			break
		}
	}

	// Activities in the window: aggregate + compact list.
	if activities, err := s.deps.Repo.ListActivities(ctx, athleteID, entities.Date(from), entities.Date(to)); err == nil {
		byFamily := map[string]map[string]float64{}
		var list []map[string]any
		for _, activity := range activities {
			family, ok := byFamily[activity.SportFamily]
			if !ok {
				family = map[string]float64{"count": 0, "minutes": 0, "km": 0}
				byFamily[activity.SportFamily] = family
			}
			family["count"]++
			family["minutes"] += float64(activity.DurationSec) / 60
			if activity.DistanceM != nil {
				family["km"] += *activity.DistanceM / 1000
			}
			entry := map[string]any{
				"date":    activity.StartTime.Format("2006-01-02"),
				"sport":   activity.Sport,
				"minutes": activity.DurationSec / 60,
			}
			if activity.DistanceM != nil {
				entry["km"] = *activity.DistanceM / 1000
			}
			if activity.AvgHR != nil {
				entry["avgHr"] = *activity.AvgHR
			}
			list = append(list, entry)
		}
		context["activities"] = map[string]any{
			"byFamily": byFamily,
			"list":     list,
			"note":     "list is newest first",
		}
	}

	// Health stats in the window: averages plus the latest values.
	if health, err := s.deps.Repo.ListDailyHealth(ctx, athleteID, entities.Date(from), entities.Date(to)); err == nil {
		var sleepScores, sleepHours, hrv, resting, battery, steps []float64
		for _, row := range health {
			if row.SleepScore != nil {
				sleepScores = append(sleepScores, float64(*row.SleepScore))
			}
			if row.SleepHours != nil {
				sleepHours = append(sleepHours, *row.SleepHours)
			}
			if row.HRVMS != nil {
				hrv = append(hrv, float64(*row.HRVMS))
			}
			if row.RestingHR != nil {
				resting = append(resting, float64(*row.RestingHR))
			}
			if row.BodyBattery != nil {
				battery = append(battery, float64(*row.BodyBattery))
			}
			if row.Steps != nil {
				steps = append(steps, float64(*row.Steps))
			}
		}
		latest := map[string]any{}
		if len(health) > 0 {
			last := health[len(health)-1]
			for key, value := range map[string]any{
				"sleepScore": last.SleepScore, "sleepHours": last.SleepHours, "hrvMs": last.HRVMS,
				"restingHr": last.RestingHR, "bodyBattery": last.BodyBattery, "steps": last.Steps,
			} {
				if value != nil {
					latest[key] = value
				}
			}
		}
		context["health"] = map[string]any{
			"daysWithData": len(health),
			"avg": map[string]any{
				"sleepScore":  avg(sleepScores),
				"sleepHours":  avg(sleepHours),
				"hrvMs":       avg(hrv),
				"restingHr":   avg(resting),
				"bodyBattery": avg(battery),
				"steps":       avg(steps),
			},
			"latest": latest,
		}
	}

	raw, err := json.Marshal(context)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func avg(values []float64) any {
	if len(values) == 0 {
		return nil
	}
	sum := 0.0
	for _, value := range values {
		sum += value
	}
	return sum / float64(len(values))
}
