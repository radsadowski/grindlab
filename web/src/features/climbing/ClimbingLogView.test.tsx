import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createClimbingSession, deleteClimbingSession, listClimbingSessions } from "@vcoach/shared";
import { ClimbingLogView } from "./ClimbingLogView";

vi.mock("@vcoach/shared", () => ({
  createClimbingSession: vi.fn(),
  deleteClimbingSession: vi.fn(),
  listClimbingSessions: vi.fn(),
}));

const existingSession = {
  id: "c1",
  athleteId: "a1",
  sessionDate: "2026-11-23",
  venue: "Kilter board",
  discipline: "boulder" as const,
  hardestSent: "6C+",
  hardestAttempted: "7A",
  attempts: 14,
  rpe: 8,
  notes: "",
  createdAt: "2026-11-23T10:00:00Z",
};

function renderClimbingLog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ClimbingLogView />
    </QueryClientProvider>,
  );
}

describe("ClimbingLogView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listClimbingSessions).mockResolvedValue([existingSession]);
    vi.mocked(createClimbingSession).mockResolvedValue({ ...existingSession, id: "c2" });
    vi.mocked(deleteClimbingSession).mockResolvedValue();
  });

  it("creates a session with the entered grade and matching attempted fallback", async () => {
    const user = userEvent.setup();
    renderClimbingLog();

    expect(await screen.findByText("Kilter board")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Hardest sent"), "7A");
    await user.click(screen.getByRole("button", { name: "Log session" }));

    await waitFor(() => expect(createClimbingSession).toHaveBeenCalledOnce());
    expect(vi.mocked(createClimbingSession).mock.calls[0][0]).toEqual({
      sessionDate: expect.any(String),
      venue: undefined,
      discipline: "boulder",
      hardestSent: "7A",
      hardestAttempted: "7A",
      attempts: 0,
      rpe: undefined,
    });
  });

  it("deletes the selected climbing session", async () => {
    const user = userEvent.setup();
    renderClimbingLog();

    expect(await screen.findByText("Kilter board")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteClimbingSession).toHaveBeenCalledWith("c1"));
  });
});
