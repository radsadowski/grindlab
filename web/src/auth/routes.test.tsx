import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: {
    enabled: true,
    status: "unauthenticated" as "unauthenticated" | "authenticated" | "loading" | "disabled",
    error: null as string | null,
    login: vi.fn(),
    completeLogin: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("./AuthProvider", () => ({
  useAuth: () => mocks.auth,
}));

import { CallbackView } from "./CallbackView";
import { ProtectedRoute } from "./ProtectedRoute";

beforeEach(() => {
  mocks.auth.status = "unauthenticated";
  mocks.auth.login.mockReset();
  mocks.auth.completeLogin.mockReset();
});

describe("ProtectedRoute", () => {
  it("starts sign-in and preserves the requested internal destination", async () => {
    render(
      <MemoryRouter initialEntries={["/goals?view=active"]}>
        <Routes>
          <Route path="/" element={<ProtectedRoute />}>
            <Route path="goals" element={<div>Goals page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Redirecting to secure sign-in…")).toBeInTheDocument();
    expect(mocks.auth.login).toHaveBeenCalledWith("/goals?view=active");
  });

  it("renders the protected application for an authenticated user", () => {
    mocks.auth.status = "authenticated";
    render(
      <MemoryRouter initialEntries={["/goals"]}>
        <Routes>
          <Route path="/" element={<ProtectedRoute />}>
            <Route path="goals" element={<div>Goals page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Goals page")).toBeInTheDocument();
  });

  it("does not redirect in explicit development mode", () => {
    mocks.auth.status = "disabled";
    render(
      <MemoryRouter initialEntries={["/goals"]}>
        <Routes>
          <Route path="/" element={<ProtectedRoute />}>
            <Route path="goals" element={<div>Goals page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Goals page")).toBeInTheDocument();
    expect(mocks.auth.login).not.toHaveBeenCalled();
  });
});

describe("CallbackView", () => {
  it("completes the exchange and returns to the requested page", async () => {
    mocks.auth.completeLogin.mockResolvedValue("/plan");
    render(
      <MemoryRouter initialEntries={["/auth/callback?code=abc&state=xyz"]}>
        <Routes>
          <Route path="/auth/callback" element={<CallbackView />} />
          <Route path="/plan" element={<div>Plan page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Plan page")).toBeInTheDocument();
    expect(mocks.auth.completeLogin).toHaveBeenCalledWith("abc", "xyz");
  });

  it("shows a safe retry state when the callback is rejected", async () => {
    mocks.auth.completeLogin.mockRejectedValue(new Error("The sign-in response did not match this request."));
    render(
      <MemoryRouter initialEntries={["/auth/callback?code=abc&state=wrong"]}>
        <Routes>
          <Route path="/auth/callback" element={<CallbackView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Sign-in failed" })).toBeInTheDocument();
    expect(screen.getByText("The sign-in response did not match this request.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/login");
  });
});
