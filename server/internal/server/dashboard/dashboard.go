// Package dashboard exposes the metric history HTTP endpoints.
package dashboard

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	domainerrors "github.com/radosny/vcoach/server/internal/errors"
	"github.com/radosny/vcoach/server/internal/server/httpx"
	dashboardsvc "github.com/radosny/vcoach/server/internal/service/dashboard"
	summarysvc "github.com/radosny/vcoach/server/internal/service/summary"
)

type handler struct {
	svc       *dashboardsvc.Service
	summaries *summarysvc.Service
}

// Routes registers dashboard endpoints on the /api router.
func Routes(r chi.Router, svc *dashboardsvc.Service, summaries *summarysvc.Service) {
	h := &handler{svc: svc, summaries: summaries}
	r.Get("/health", h.dailyHealth)
	r.Get("/activities", h.activities)
	r.Post("/dashboard/summary", h.summary)
	r.Get("/dashboard/summary", h.summaryList)
	r.Get("/dashboard/summary/{id}", h.summaryTask)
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
// @Summary      Submit a training summary task
// @Description  Creates an asynchronous summary task (202): a background worker generates the report and stores it; poll the task by ID until its status is done or failed.
// @Tags         dashboard
// @Accept       json
// @Produce      json
// @Param        body body object true "{days: 7}"
// @Success      202 {object} entities.SummaryTask
// @Failure      400 {object} httpx.ErrorResponse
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

	task, err := h.summaries.Submit(r.Context(), httpx.AthleteID(r.Context()), body.Days)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusAccepted, task)
}

// summaryTask godoc
// @Summary      Get a summary task
// @Description  Poll a summary task: status pending/running while the worker generates, done with content or failed with error afterwards.
// @Tags         dashboard
// @Produce      json
// @Param        id path string true "Task ID"
// @Success      200 {object} entities.SummaryTask
// @Failure      400 {object} httpx.ErrorResponse
// @Failure      404 {object} httpx.ErrorResponse
// @Router       /dashboard/summary/{id} [get]
func (h *handler) summaryTask(w http.ResponseWriter, r *http.Request) {
	taskID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.WriteError(w, domainerrors.NewValidationError("invalid task id %q", chi.URLParam(r, "id")))
		return
	}

	task, err := h.summaries.Get(r.Context(), httpx.AthleteID(r.Context()), taskID)
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, task)
}

// summaryList godoc
// @Summary      List summary tasks
// @Description  Recent summary tasks, newest first — a history of generated reports.
// @Tags         dashboard
// @Produce      json
// @Success      200 {array} entities.SummaryTask
// @Router       /dashboard/summary [get]
func (h *handler) summaryList(w http.ResponseWriter, r *http.Request) {
	tasks, err := h.summaries.List(r.Context(), httpx.AthleteID(r.Context()))
	if err != nil {
		httpx.WriteError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, tasks)
}
