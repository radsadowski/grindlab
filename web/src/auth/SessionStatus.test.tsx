import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: {
    enabled: true,
    status: "authenticated" as "authenticated" | "unauthenticated",
    error: null as string | null,
    login: vi.fn(),
    completeLogin: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("./AuthProvider", () => ({
  useAuth: () => mocks.auth,
}));

import { AccessNotice, SessionPanel } from "./SessionStatus";

function renderStatus() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionPanel />
      <AccessNotice />
    </QueryClientProvider>,
  );
}

function sessionResponse(entitlement: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          athleteId: "athlete-1",
          entitlement,
          locale: "en",
          trialEndsAt: "2026-11-08T12:00:00Z",
        }),
        { status: 200 },
      ),
    ),
  );
}

afterEach(() => {
  mocks.auth.status = "authenticated";
  mocks.auth.logout.mockReset();
  vi.unstubAllGlobals();
});

describe("SessionStatus", () => {
  it("shows the server-evaluated expired trial and pauses coaching", async () => {
    sessionResponse("expired");
    renderStatus();

    expect(await screen.findByText("Trial ended")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Coaching is paused.");
  });

  it("shows full access without an expiry warning", async () => {
    sessionResponse("active");
    renderStatus();

    expect(await screen.findByText("Full access")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("signs out through the auth provider", async () => {
    sessionResponse("active");
    renderStatus();
    await screen.findByText("Full access");

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(mocks.auth.logout).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByText("Checking access…")).not.toBeInTheDocument());
  });
});
