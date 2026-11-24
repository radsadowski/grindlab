import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { generateDashboardSummary, getSummaryTask } from "@vcoach/shared";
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
    // Poll while pending/running; stop once done or failed.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "done" || status === "failed" ? false : POLL_INTERVAL_MS;
    },
  });

  const submit = useMutation({
    mutationFn: () => generateDashboardSummary(days),
    onSuccess: (created) => {
      setTaskId(created.id);
      queryClient.invalidateQueries({ queryKey: ["summary-task"] });
    },
  });

  // Reset the poll target when the query data arrives for a new task.
  useEffect(() => {
    if (task.data?.status === "done" || task.data?.status === "failed") {
      queryClient.invalidateQueries({ queryKey: ["summary-history"] });
    }
  }, [task.data?.status, queryClient]);

  const busy = submit.isPending || task.data?.status === "pending" || task.data?.status === "running";
  const content = task.data?.status === "done" ? task.data.content : null;
  const error =
    task.data?.status === "failed" ? task.data.error ?? "summary generation failed" : null;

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
        {busy && (
          <p className="text-sm text-neutral-500">
            {submit.isPending
              ? "Submitting…"
              : task.data?.status === "pending"
                ? "Queued — the coach will pick it up shortly…"
                : "Analyzing your training, recovery and goals… (this can take a few minutes)"}
          </p>
        )}
        {error && (
          <p className="text-sm text-red-400">{error}</p>
        )}
        {content && (
          <div className="prose prose-invert prose-sm max-w-none prose-p:my-2 prose-strong:text-neutral-100">
            <ReactMarkdown>{content}</ReactMarkdown>
          </div>
        )}
        {!content && !busy && !error && (
          <p className="text-sm text-neutral-500">
            Pick a period and hit Generate — the coach reviews your last {days} days.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
