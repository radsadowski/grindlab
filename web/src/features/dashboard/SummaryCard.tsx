import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { generateDashboardSummary, getSummaryTask, listSummaryTasks } from "@vcoach/shared";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { Icon } from "../../components/ui/icons";
import { cn } from "../../lib/utils";

const PERIODS = [7, 30] as const;
const POLL_INTERVAL_MS = 2000;

export function SummaryCard() {
  const queryClient = useQueryClient();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const [taskId, setTaskId] = useState<string | null>(null);

  const task = useQuery({
    queryKey: ["summary-task", taskId],
    queryFn: () => getSummaryTask(taskId!),
    enabled: !!taskId,
    // Poll while the task is pending, running, or failed-awaiting-retry;
    // stop only when it is done (or the task was never fetched).
    refetchInterval: (query) => (query.state.data?.status === "done" ? false : POLL_INTERVAL_MS),
  });

  // Load the most recent completed summary on mount so the dashboard
  // always shows the latest report instead of an empty state.
  const history = useQuery({ queryKey: ["summary-history"], queryFn: listSummaryTasks });
  useEffect(() => {
    if (taskId || !history.data) return;
    const latestDone = history.data.find((entry) => entry.status === "done");
    if (latestDone) {
      setTaskId(latestDone.id);
    }
  }, [history.data, taskId]);

  const submit = useMutation({
    mutationFn: () => generateDashboardSummary(days),
    onSuccess: (created) => {
      setTaskId(created.id);
      queryClient.invalidateQueries({ queryKey: ["summary-task"] });
    },
  });

  // Refresh the history once a task settles.
  useEffect(() => {
    if (task.data?.status === "done") {
      queryClient.invalidateQueries({ queryKey: ["summary-history"] });
    }
  }, [task.data?.status, queryClient]);

  const status = task.data?.status;
  const busy = submit.isPending || status === "pending" || status === "running" || status === "failed";
  const content = status === "done" ? task.data?.content : null;

  let retryNote: string | null = null;
  if (status === "failed" && task.data) {
    const nextIn = task.data.nextAttemptAt
      ? Math.max(0, Math.round((new Date(task.data.nextAttemptAt).getTime() - Date.now()) / 60000))
      : 0;
    retryNote =
      `Attempt ${task.data.attempts} failed — retrying automatically` +
      (nextIn > 0 ? ` in ~${nextIn} min` : " shortly") +
      (task.data.error ? ` (${task.data.error})` : "");
  }

  return (
    <Card variant="pine">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2 text-volt">
            <Icon name="spark" className="size-5" />
            <p className="text-[10px] font-bold uppercase tracking-[0.18em]">Training summary</p>
          </div>
          <CardTitle className="text-3xl text-white sm:text-4xl">Coach’s briefing</CardTitle>
          <CardDescription className="text-[#c2d2c8]">
            An honest read on how you're doing — training, recovery and goals, mixed together.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-full border border-white/15 bg-white/5 p-1" role="group" aria-label="Summary period">
            {PERIODS.map((period) => (
              <button
                key={period}
                type="button"
                aria-pressed={period === days}
                onClick={() => setDays(period)}
                className={cn(
                  "min-h-10 min-w-11 rounded-full px-3 text-xs font-bold transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt",
                  period === days ? "bg-volt text-pine" : "text-[#c2d2c8] hover:bg-white/10 hover:text-white",
                )}
              >
                {period}d
              </button>
            ))}
          </div>
          <Button onClick={() => submit.mutate()} disabled={busy}>
            {busy ? "Generating…" : "Generate"}
          </Button>
        </div>
      </div>
      <CardContent className="border-t border-white/10 pt-5">
        {submit.isPending ? <p role="status" className="text-sm text-[#c2d2c8]">Submitting…</p> : null}
        {status === "pending" ? (
          <p role="status" className="text-sm text-[#c2d2c8]">Queued — the coach will pick it up shortly…</p>
        ) : null}
        {status === "running" ? (
          <p role="status" className="text-sm text-[#c2d2c8]">
            🤔 Analyzing your training, recovery and goals… (this can take a few minutes)
          </p>
        ) : null}
        {retryNote ? <p role="status" className="text-sm text-amber-300">🔁 {retryNote}</p> : null}
        {content ? (
          <>
            {status === "done" && task.data?.completedAt && !busy ? (
              <p className="mb-4 text-xs font-medium text-[#9eb7a7]">
                📅 Last {task.data.days} days · generated{" "}
                {new Date(task.data.completedAt).toLocaleString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            ) : null}
            <div className="prose prose-invert prose-sm max-w-none break-words prose-headings:font-display prose-headings:text-2xl prose-headings:font-semibold prose-headings:text-white prose-p:leading-6 prose-strong:text-white prose-em:text-[#c2d2c8] prose-th:text-white prose-td:text-[#c2d2c8] prose-li:marker:text-volt">
              <ReactMarkdown>{content}</ReactMarkdown>
            </div>
          </>
        ) : null}
        {!content && !busy ? (
          <p className="max-w-2xl text-sm leading-6 text-[#c2d2c8]">
            Pick a period and hit Generate — the coach reviews your last {days} days.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
