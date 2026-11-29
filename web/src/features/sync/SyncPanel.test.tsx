import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getSyncStatus, syncNow } from "@vcoach/shared";
import { SyncPanel } from "./SyncPanel";

vi.mock("@vcoach/shared", () => ({
  getSyncStatus: vi.fn(),
  syncNow: vi.fn(),
}));

function renderSyncPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SyncPanel />
    </QueryClientProvider>,
  );
}

describe("SyncPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSyncStatus).mockResolvedValue({ sources: [] });
    vi.mocked(syncNow).mockResolvedValue({ activitiesSynced: 2, healthDaysSynced: 5, errors: [] });
  });

  it("syncs on demand and reports the result", async () => {
    const user = userEvent.setup();
    renderSyncPanel();

    await user.click(await screen.findByRole("button", { name: "Sync now" }));

    expect(syncNow).toHaveBeenCalledOnce();
    expect(await screen.findByText("Synced 2 activities, 5 health days.")).toBeInTheDocument();
  });
});
