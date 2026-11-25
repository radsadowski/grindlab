import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { generateDashboardSummary, getSummaryTask, listSummaryTasks } from "@vcoach/shared";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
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
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Training summary</CardTitle>
          <CardDescription>
            An honest read on how you're doing — training, recovery and goals, mixed together.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-neutral-700">
            {PERIODS.map((period) => (
              <button
                key={period}
                onClick={() => setDays(period)}
                className={cn(
                  "px-3 py-1.5 text-sm",
                  period === days
                    ? "bg-neutral-800 text-neutral-100"
                    : "text-neutral-400 hover:bg-neutral-800/60",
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
      <CardContent>
        {submit.isPending && <p className="text-sm text-neutral-500">Submitting…</p>}
        {status === "pending" && (
          <p className="text-sm text-neutral-500">Queued — the coach will pick it up shortly…</p>
        )}
        {status === "running" && (
          <p className="text-sm text-neutral-500">
            🤔 Analyzing your training, recovery and goals… (this can take a few minutes)
          </p>
        )}
        {retryNote && <p className="text-sm text-amber-400">🔁 {retryNote}</p>}
        {content && (
          <>
            {status === "done" && task.data?.completedAt && !busy && (
              <p className="mb-2 text-xs text-neutral-500">
                📅 Last {task.data.days} days · generated{" "}
                {new Date(task.data.completedAt).toLocaleString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
            <div className="prose prose-invert prose-sm max-w-none prose-headings:text-neutral-100 prose-headings:font-semibold prose-th:text-neutral-300 prose-td:text-neutral-300 prose-strong:text-neutral-100 prose-em:text-neutral-300">
              <ReactMarkdown>{content}</ReactMarkdown>
            </div>
          </>
        )}
        {!content && !busy && (
          <p className="text-sm text-neutral-500">
            Pick a period and hit Generate — the coach reviews your last {days} days.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
