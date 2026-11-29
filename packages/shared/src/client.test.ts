import { afterEach, describe, expect, it, vi } from "vitest";
import { setBearerToken, setUnauthorizedHandler } from "./auth";
import { ApiError, apiFetch, getHealth } from "./client";

describe("apiFetch", () => {
  afterEach(() => {
    setBearerToken(null);
    setUnauthorizedHandler(null);
    vi.unstubAllGlobals();
  });

  it("decodes successful JSON responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: "ok" }), { status: 200 }),
      ),
    );

    const health = await getHealth();
    expect(health.status).toBe("ok");
  });

  it("attaches the current bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    setBearerToken("signed-id-token");

    await getHealth();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer signed-id-token");
  });

  it("notifies the app when a session is unauthorized", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(`{"error":"authentication required"}`, { status: 401 })),
    );

    await expect(apiFetch("/api/goals")).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("throws ApiError with status and body on failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(`{"error":"invalid grade"}`, { status: 400 }),
      ),
    );

    try {
      await apiFetch("/api/goals");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiError = err as ApiError;
      expect(apiError.status).toBe(400);
      expect(apiError.body).toContain("invalid grade");
    }
  });
});
