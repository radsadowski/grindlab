package httpx

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
)

// EventStream writes SSE frames and remembers the first transport error so no
// more work is attempted on a broken client connection.
type EventStream struct {
	writer  http.ResponseWriter
	flusher http.Flusher
	err     error
}

// NewEventStream marks the response as non-cacheable and flushes the headers,
// allowing clients to receive the first delta as soon as it is produced.
func NewEventStream(w http.ResponseWriter) (*EventStream, bool) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		return nil, false
	}
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store, no-transform")
	w.Header().Set("X-Accel-Buffering", "no")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()
	return &EventStream{writer: w, flusher: flusher}, true
}

// WriteEvent serializes and flushes an SSE event. Once a transport or encoding
// error occurs, the stream is closed to subsequent events.
func (s *EventStream) WriteEvent(event string, value any) bool {
	if s.err != nil {
		return false
	}
	if event == "" {
		s.err = errors.New("httpx: event name is required")
		return false
	}
	payload, err := json.Marshal(value)
	if err != nil {
		s.err = fmt.Errorf("httpx: encode %s event: %w", event, err)
		return false
	}
	if _, err := fmt.Fprintf(s.writer, "event: %s\ndata: %s\n\n", event, payload); err != nil {
		s.err = fmt.Errorf("httpx: write %s event: %w", event, err)
		return false
	}
	s.flusher.Flush()
	return true
}

// Err returns the first streaming error, if any, for logging with the request ID.
func (s *EventStream) Err() error {
	return s.err
}
