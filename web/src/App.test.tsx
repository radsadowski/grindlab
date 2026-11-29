import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

vi.mock("./features/sync/SyncPanel", () => ({
  SyncPanel: () => <div>Garmin sync</div>,
}));

const destinations = [
  { path: "/", label: "Dashboard" },
  { path: "/chat", label: "Chat" },
  { path: "/plan", label: "Plan" },
  { path: "/goals", label: "Goals" },
  { path: "/climbing", label: "Climbing log" },
  { path: "/profile", label: "Profile" },
];

function renderApp(initialEntry = "/") {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/" element={<App />}>
            {destinations.map(({ path, label }) =>
              path === "/" ? (
                <Route key={path} index element={<div>Dashboard page</div>} />
              ) : (
                <Route key={path} path={path.slice(1)} element={<div>{label} page</div>} />
              ),
            )}
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("App navigation", () => {
  it("links every destination and marks the current route", () => {
    renderApp("/goals");

    const navigation = screen.getByRole("navigation", { name: "Primary navigation" });
    for (const destination of destinations) {
      expect(within(navigation).getByRole("link", { name: destination.label })).toHaveAttribute(
        "href",
        destination.path,
      );
    }
    expect(within(navigation).getByRole("link", { name: "Goals" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("closes mobile navigation with Escape and restores focus", async () => {
    const user = userEvent.setup();
    renderApp();

    const trigger = screen.getByRole("button", { name: "Open navigation" });
    await user.click(trigger);
    expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes mobile navigation after selecting a destination", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    const navigation = screen.getByRole("navigation", { name: "Mobile navigation" });
    await user.click(within(navigation).getByRole("link", { name: "Plan" }));

    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).not.toBeInTheDocument();
    expect(screen.getByText("Plan page")).toBeInTheDocument();
  });
});
