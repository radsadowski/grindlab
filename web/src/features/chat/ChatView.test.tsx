import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createChatSession, listChatMessages, listChatSessions, streamChatMessage } from "@vcoach/shared";
import { ChatView } from "./ChatView";

vi.mock("@vcoach/shared", () => ({
  createChatSession: vi.fn(),
  listChatMessages: vi.fn(),
  listChatSessions: vi.fn().mockResolvedValue([]),
  streamChatMessage: vi.fn(),
}));

const canonicalSession = { id: "s1", athleteId: "a1", title: "Training coach", createdAt: "", updatedAt: "" };

function renderChat(initialEntry = "/chat") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/chat/:sessionId" element={<ChatView />} />
          <Route path="/chat" element={<ChatView />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ChatView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(createChatSession).mockResolvedValue(canonicalSession);
    vi.mocked(listChatMessages).mockResolvedValue([]);
    vi.mocked(listChatSessions).mockResolvedValue([]);
    window.history.replaceState({}, "", "/chat");
  });

  it("resumes the canonical chat without multi-chat controls", async () => {
    renderChat();

    await waitFor(() => expect(createChatSession).toHaveBeenCalledWith());
    expect(listChatSessions).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "New chat" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show conversations" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Conversations" })).not.toBeInTheDocument();
  });

  it("shows history messages from the canonical session", async () => {
    vi.mocked(listChatMessages).mockResolvedValue([
      {
        id: "1",
        chatSessionId: "s1",
        athleteId: "a1",
        role: "user",
        content: "hello coach",
        toolCalls: null,
        createdAt: "2026-11-23T10:00:00Z",
      },
      {
        id: "2",
        chatSessionId: "s1",
        athleteId: "a1",
        role: "assistant",
        content: "hello athlete",
        toolCalls: null,
        createdAt: "2026-11-23T10:00:05Z",
      },
    ]);
    renderChat();

    expect(await screen.findByText("hello coach")).toBeInTheDocument();
    expect(screen.getByText("hello athlete")).toBeInTheDocument();
    expect(listChatMessages).toHaveBeenCalledWith("s1");
  });

  it("streams the coach reply into the same chat", async () => {
    vi.mocked(streamChatMessage).mockImplementation(async (_id, _content, onDelta) => {
      onDelta("Plan ");
      onDelta("is ready");
      return "2";
    });
    renderChat();

    const input = await screen.findByPlaceholderText("Message the coach…");
    await userEvent.type(input, "make me a plan");
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(screen.getByText(/Plan is ready/)).toBeInTheDocument());
    expect(screen.getByText("make me a plan")).toBeInTheDocument();
    expect(streamChatMessage).toHaveBeenCalledWith("s1", "make me a plan", expect.any(Function));
    expect(createChatSession).toHaveBeenCalledOnce();
  });

  it("surfaces stream errors", async () => {
    vi.mocked(streamChatMessage).mockRejectedValue(new Error("coach is unavailable"));
    renderChat();

    const input = await screen.findByPlaceholderText("Message the coach…");
    await userEvent.type(input, "hello");
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(screen.getByText(/coach is unavailable/)).toBeInTheDocument());
  });
});
