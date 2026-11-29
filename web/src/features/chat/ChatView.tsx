import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createChatSession, listChatMessages, streamChatMessage } from "@vcoach/shared";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icons";
import { MessageBubble } from "./MessageBubble";

type DisplayMessage = {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
};

export function ChatView() {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const session = useQuery({ queryKey: ["chat-session"], queryFn: () => createChatSession() });
  const sessionId = session.data?.id;

  const history = useQuery({
    queryKey: ["chat-messages", sessionId],
    queryFn: () => listChatMessages(sessionId!),
    enabled: !!sessionId,
  });

  useEffect(() => {
    if (history.data) {
      setMessages(history.data.map((message) => ({ role: message.role, content: message.content })));
    }
  }, [history.data]);

  useEffect(() => {
    const reduceMotion =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages]);

  const send = useMutation({
    mutationFn: async (content: string) => {
      if (!sessionId) throw new Error("chat session is unavailable");
      await streamChatMessage(sessionId, content, (delta) => {
        setMessages((current) => {
          const next = [...current];
          const last = next[next.length - 1];
          if (last?.role === "assistant" && last.streaming) {
            next[next.length - 1] = { ...last, content: last.content + delta };
          } else {
            next.push({ role: "assistant", content: delta, streaming: true });
          }
          return next;
        });
      });
    },
    onMutate: (content) => {
      setError(null);
      setMessages((current) => [...current, { role: "user", content }]);
    },
    onSuccess: () => {
      setMessages((current) =>
        current.map((message) => (message.streaming ? { ...message, streaming: false } : message)),
      );
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "chat-session" });
    },
    onError: (err) => {
      setMessages((current) => current.filter((message) => !message.streaming));
      setError(err instanceof Error ? err.message : "chat failed");
    },
  });

  const submit = () => {
    const content = input.trim();
    if (!content || send.isPending || !sessionId) return;
    setInput("");
    send.mutate(content);
  };

  const loadError = session.error ?? history.error;
  const visibleError = error ?? (loadError instanceof Error ? loadError.message : null);

  return (
    <section className="flex h-[calc(100dvh-4.5rem)] min-h-0 flex-col bg-canvas lg:h-dvh" aria-label="Coach conversation">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-8 text-center sm:py-16">
              <span className="mx-auto grid size-14 rotate-[-5deg] place-items-center rounded-2xl bg-volt text-pine shadow-card"><Icon name="spark" className="size-7" /></span>
              <p className="mt-6 text-[10px] font-bold uppercase tracking-[0.2em] text-ember">Your AI training partner</p>
              <h1 className="mt-3 text-balance font-display text-4xl font-semibold leading-none tracking-tight text-ink sm:text-5xl">What are we training for?</h1>
              <p className="mx-auto mt-5 max-w-md text-sm leading-6 text-muted sm:text-base">
                Ask the coach for a goal and a training plan — start with <span className="font-semibold text-ink">“I want to run a 10K in 12 weeks.”</span>
              </p>
              <div className="mx-auto mt-7 flex max-w-sm items-center gap-3">
                <span className="h-px flex-1 bg-line" /><Icon name="arrow" className="size-4 -rotate-90 text-subtle" /><span className="h-px flex-1 bg-line" />
              </div>
            </div>
          ) : null}
          {messages.map((message, index) => (
            <MessageBubble key={index} message={message} />
          ))}
          {visibleError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800 shadow-card">
              <p className="font-semibold">The coach couldn’t answer</p>
              <p className="mt-1">{visibleError}</p>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-line bg-surface/95 p-3 sm:p-4">
        <div className="mx-auto max-w-3xl rounded-[20px] border border-line bg-white p-2 shadow-lift transition-[border-color,box-shadow] duration-150 focus-within:border-pine/35 focus-within:ring-3 focus-within:ring-pine/8">
          <label htmlFor="coach-message" className="sr-only">Message the coach</label>
          <textarea
            id="coach-message"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder="Message the coach…"
            rows={2}
            className="min-h-[68px] w-full resize-none rounded-t-[14px] border-0 bg-transparent px-3 py-2 text-base leading-6 text-ink outline-none placeholder:text-subtle sm:text-sm"
          />
          <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-1">
            <p className="hidden text-[11px] text-subtle sm:block"><kbd className="font-sans font-semibold text-muted">Enter</kbd> to send · <kbd className="font-sans font-semibold text-muted">Shift + Enter</kbd> for a new line</p>
            <p className="text-[11px] text-subtle sm:hidden">Shift + Enter for a new line</p>
            <Button onClick={submit} disabled={send.isPending || !input.trim() || !sessionId} size="sm">
              <span>{send.isPending ? "Sending…" : "Send"}</span><Icon name="send" className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
