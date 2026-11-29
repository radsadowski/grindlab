import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getAuthSession, setBearerToken } from "@vcoach/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, REFRESH_TOKEN_KEY, useAuth } from "./AuthProvider";

function token(claims: Record<string, unknown>): string {
  const encode = (value: Record<string, unknown>) =>
    btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}.signature`;
}

function Harness() {
  const auth = useAuth();
  const [destination, setDestination] = useState("");
  const [error, setError] = useState("");
  return (
    <div>
      <span>{auth.status}</span>
      <span>{destination}</span>
      <span>{error}</span>
      <button
        type="button"
        onClick={() =>
          void auth
            .completeLogin("authorization-code", "expected-state")
            .then(setDestination)
            .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "failed"))
        }
      >
        Complete
      </button>
    </div>
  );
}

afterEach(() => {
  sessionStorage.clear();
  setBearerToken(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("AuthProvider callback", () => {
  it("restores a tab session through the refresh-token grant", async () => {
    vi.stubEnv("VITE_COGNITO_DOMAIN", "https://login.grindlab.pro");
    vi.stubEnv("VITE_COGNITO_CLIENT_ID", "client-123");
    sessionStorage.setItem(REFRESH_TOKEN_KEY, "stored-refresh");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id_token: token({
            sub: "athlete-1",
            aud: "client-123",
            exp: Math.floor(Date.now() / 1000) + 3600,
          }),
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await screen.findByText("authenticated");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://login.grindlab.pro/oauth2/token");
    expect((init.body as URLSearchParams).get("grant_type")).toBe("refresh_token");
    expect(sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBe("stored-refresh");
  });

  it("validates state, exchanges the code, and installs the bearer token", async () => {
    vi.stubEnv("VITE_COGNITO_DOMAIN", "https://login.grindlab.pro");
    vi.stubEnv("VITE_COGNITO_CLIENT_ID", "client-123");
    sessionStorage.setItem(
      "grindlab.auth.transaction",
      JSON.stringify({
        verifier: "verifier-123",
        state: "expected-state",
        nonce: "expected-nonce",
        returnTo: "/plan",
        createdAt: Date.now(),
      }),
    );
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id_token: token({
            sub: "athlete-1",
            aud: "client-123",
            exp: Math.floor(Date.now() / 1000) + 3600,
            nonce: "expected-nonce",
          }),
          refresh_token: "refresh-1",
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await screen.findByText("unauthenticated");
    await userEvent.click(screen.getByRole("button", { name: "Complete" }));

    await screen.findByText("authenticated");
    expect(screen.getByText("/plan")).toBeInTheDocument();
    expect(sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBe("refresh-1");

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ athleteId: "athlete-1", entitlement: "trialing", locale: "en", trialEndsAt: "2026-12-05T00:00:00Z" }),
        { status: 200 },
      ),
    );
    await getAuthSession();
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect(url).toBe("/api/auth/session");
    expect(new Headers(init.headers).get("authorization")).toMatch(/^Bearer /);
  });

  it("rejects a callback whose state does not match the stored transaction", async () => {
    vi.stubEnv("VITE_COGNITO_DOMAIN", "https://login.grindlab.pro");
    vi.stubEnv("VITE_COGNITO_CLIENT_ID", "client-123");
    sessionStorage.setItem(
      "grindlab.auth.transaction",
      JSON.stringify({
        verifier: "verifier-123",
        state: "different-state",
        nonce: "expected-nonce",
        returnTo: "/",
        createdAt: Date.now(),
      }),
    );

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await screen.findByText("unauthenticated");
    await userEvent.click(screen.getByRole("button", { name: "Complete" }));

    await screen.findByText("This sign-in response is invalid or has expired.");
    expect(screen.queryByText("authenticated")).not.toBeInTheDocument();
  });

  it("clears the session when the API rejects the token", async () => {
    vi.stubEnv("VITE_COGNITO_DOMAIN", "https://login.grindlab.pro");
    vi.stubEnv("VITE_COGNITO_CLIENT_ID", "client-123");
    sessionStorage.setItem(
      "grindlab.auth.transaction",
      JSON.stringify({
        verifier: "verifier-123",
        state: "expected-state",
        nonce: "expected-nonce",
        returnTo: "/",
        createdAt: Date.now(),
      }),
    );
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id_token: token({
            sub: "athlete-1",
            aud: "client-123",
            exp: Math.floor(Date.now() / 1000) + 3600,
            nonce: "expected-nonce",
          }),
          refresh_token: "refresh-1",
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await screen.findByText("unauthenticated");
    await userEvent.click(screen.getByRole("button", { name: "Complete" }));
    await screen.findByText("authenticated");

    fetchMock.mockResolvedValueOnce(new Response(`{"error":"authentication required"}`, { status: 401 }));
    await expect(getAuthSession()).rejects.toMatchObject({ status: 401 });

    await waitFor(() => expect(screen.getByText("unauthenticated")).toBeInTheDocument());
    expect(sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });
});
