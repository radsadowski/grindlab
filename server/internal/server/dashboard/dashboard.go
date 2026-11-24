// Package dashboard exposes the metric history HTTP endpoints.
package dashboard

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	domainerrors "github.com/radosny/vcoach/server/internal/errors"
	"github.com/radosny/vcoach/server/internal/server/httpx"
	coachsvc "github.com/radosny/vcoach/server/internal/service/coach"
	dashboardsvc "github.com/radosny/vcoach/server/internal/service/dashboard"
)

type handler struct {
	svc   *dashboardsvc.Service
	coach *coachsvc.Service
}

// Routes registers dashboard endpoints on the /api router.
func Routes(r chi.Router, svc *dashboardsvc.Service, coach *coachsvc.Service) {
	h := &handler{svc: svc, coach: coach}
	r.Get("/health", h.dailyHealth)
	r.Get("/activities", h.activities)
	r.Post("/dashboard/summary", h.summary)
}

// dailyHealth godoc
// @Summary      Get daily health history
// @Description  Per-day sleep score and duration, HRV, resting HR, body battery, stress, steps and weight for the look-back window.
// @Tags         dashboard
// @Produce      json
// @Param        days query int false "Look-back window in days (default 30, max 90)"
// @Success      200 {array} entities.DailyHealth
// @Failure      400 {object} httpx.ErrorResponse
// @Router       /health [get]
func (h *handler) dailyHealth(w http.ResponseWriter, r *http.Request) {
	days, err := daysParam(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	rows, err := h.svc.DailyHealth(r.Context(), httpx.AthleteID(r.Context()), days)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, rows)
}

// activities godoc
// @Summary      Get activity history
// @Description  Garmin activities in the look-back window: sport, date, duration, distance, heart rate, VO2max.
// @Tags         dashboard
// @Produce      json
// @Param        days query int false "Look-back window in days (default 30, max 90)"
// @Success      200 {array} entities.Activity
// @Failure      400 {object} httpx.ErrorResponse
// @Router       /activities [get]
func (h *handler) activities(w http.ResponseWriter, r *http.Request) {
	days, err := daysParam(r)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}

	activities, err := h.svc.Activities(r.Context(), httpx.AthleteID(r.Context()), days)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, activities)
}

func daysParam(r *http.Request) (int, error) {
	value := r.URL.Query().Get("days")
	if value == "" {
		return 0, nil
	}
	days, err := strconv.Atoi(value)
	if err != nil {
		return 0, domainerrors.NewValidationError("days must be an integer, got %q", value)
	}
	return days, nil
}

// summary godoc
// @Summary      Generate a training summary
// @Description  On-demand AI summary of the last N days: goals, plan compliance, activities and health stats mixed into an honest verdict-style report (markdown).
// @Tags         dashboard
// @Accept       json
// @Produce      json
// @Param        body body object true "{days: 7}"
// @Success      200 {object} coach.SummaryResult
// @Failure      400 {object} httpx.ErrorResponse
// @Failure      500 {object} httpx.ErrorResponse
// @Router       /dashboard/summary [post]
func (h *handler) summary(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Days int `json:"days"`
	}
	if r.Body != nil {
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			httpx.WriteError(w, domainerrors.NewValidationError("invalid JSON body: %v", err))
			return
		}
	}
	if body.Days == 0 {
		body.Days = 7
	}

	summary, err := h.coach.GenerateSummary(r.Context(), httpx.AthleteID(r.Context()), body.Days)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, summary)
}
