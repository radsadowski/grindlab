// Package dashboard exposes the metric history HTTP endpoints.
package dashboard

import (
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	domainerrors "github.com/radosny/vcoach/server/internal/errors"
	"github.com/radosny/vcoach/server/internal/server/httpx"
	dashboardsvc "github.com/radosny/vcoach/server/internal/service/dashboard"
)

type handler struct {
	svc *dashboardsvc.Service
}

// Routes registers dashboard endpoints on the /api router.
func Routes(r chi.Router, svc *dashboardsvc.Service) {
	h := &handler{svc: svc}
	r.Get("/health", h.dailyHealth)
	r.Get("/activities", h.activities)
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
