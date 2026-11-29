package httpx_test

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/radosny/vcoach/server/internal/server/httpx"
)

func TestEventStreamSetsHeadersAndFlushesEvents(t *testing.T) {
	t.Parallel()
	response := httptest.NewRecorder()
	stream, ok := httpx.NewEventStream(response)
	require.True(t, ok)
	require.True(t, response.Flushed)
	require.Equal(t, "text/event-stream; charset=utf-8", response.Header().Get("Content-Type"))
	require.Equal(t, "no-cache, no-store, no-transform", response.Header().Get("Cache-Control"))
	require.Equal(t, "no", response.Header().Get("X-Accel-Buffering"))

	require.True(t, stream.WriteEvent("delta", map[string]string{"delta": "hello"}))
	require.True(t, stream.WriteEvent("done", map[string]string{"messageId": "message-1"}))
	require.Contains(t, response.Body.String(), "event: delta\ndata: {\"delta\":\"hello\"}\n\n")
	require.Contains(t, response.Body.String(), "event: done\ndata: {\"messageId\":\"message-1\"}\n\n")
	require.NoError(t, stream.Err())
}

func TestEventStreamStopsWritingAfterTransportError(t *testing.T) {
	t.Parallel()
	response := &failingResponseWriter{header: make(http.Header)}
	stream, ok := httpx.NewEventStream(response)
	require.True(t, ok)

	require.False(t, stream.WriteEvent("delta", map[string]string{"delta": "first"}))
	require.Error(t, stream.Err())
	require.False(t, stream.WriteEvent("done", map[string]string{"messageId": "message-2"}))
	require.Equal(t, 1, response.writes)
}

type failingResponseWriter struct {
	header http.Header
	writes int
}

func (w *failingResponseWriter) Header() http.Header { return w.header }
func (w *failingResponseWriter) WriteHeader(int)     {}
func (w *failingResponseWriter) Flush()              {}
func (w *failingResponseWriter) Write([]byte) (int, error) {
	w.writes++
	if w.writes > 1 {
		return 0, errors.New("response body must not be written after failure")
	}
	return 0, errors.New("client disconnected")
}
