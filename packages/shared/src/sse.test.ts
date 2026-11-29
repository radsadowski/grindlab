import { afterEach, describe, expect, it, vi } from "vitest";
import { setBearerToken } from "./auth";

afterEach(() => {
  setBearerToken(null);
  vi.unstubAllGlobals();
});

// streamChatMessage reads from the fetch Response stream; the Node test
// environment provides ReadableStream, so we build a mock Response.
function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
}

describe("streamChatMessage", () => {
  it("forwards deltas and resolves with the message id", async () => {
    const { streamChatMessage } = await import("./sse");
    setBearerToken("signed-id-token");
    const fetchMock = vi.fn().mockResolvedValue(sseResponse([
      'event: delta\ndata: {"delta":"Hello"}\n\n',
      'event: delta\ndata: {"delta":" there"}\n\n',
      'event: done\ndata: {"messageId":"m-42"}\n\n',
    ]));

    vi.stubGlobal("fetch", fetchMock);

    const deltas: string[] = [];
    const messageId = await streamChatMessage("s1", "hi", (delta) => deltas.push(delta));

    expect(deltas).toEqual(["Hello", " there"]);
    expect(messageId).toBe("m-42");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer signed-id-token");
  });

  it("rejects on stream error events", async () => {
    const { streamChatMessage } = await import("./sse");

    const frames = ['event: error\ndata: {"error":"coach is unavailable"}\n\n'];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(sseResponse(frames)),
    );

    await expect(streamChatMessage("s1", "hi", () => {})).rejects.toThrow("coach is unavailable");
  });

  it("preserves HTTP errors for authorization handling", async () => {
    const { streamChatMessage } = await import("./sse");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(`{"error":"an active subscription is required for coaching"}`, { status: 409 })),
    );

    await expect(streamChatMessage("s1", "hi", () => {})).rejects.toMatchObject({ status: 409 });
  });
});
