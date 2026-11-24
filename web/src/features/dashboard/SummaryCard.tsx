import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { generateDashboardSummary } from "@vcoach/shared";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { cn } from "../../lib/utils";

const PERIODS = [7, 30] as const;

export function SummaryCard() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);

  const summary = useMutation({
    mutationFn: () => generateDashboardSummary(days),
  });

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
          <Button onClick={() => summary.mutate()} disabled={summary.isPending}>
            {summary.isPending ? "Analyzing…" : "Generate"}
          </Button>
        </div>
      </div>
      <CardContent>
        {summary.isPending && (
          <p className="text-sm text-neutral-500">
            Crunching your last {days} days of training, recovery and goals…
          </p>
        )}
        {summary.isError && (
          <p className="text-sm text-red-400">
            {summary.error instanceof Error ? summary.error.message : "failed to generate summary"}
          </p>
        )}
        {summary.data && (
          <div className="prose prose-invert prose-sm max-w-none prose-p:my-2 prose-strong:text-neutral-100">
            <ReactMarkdown>{summary.data.content}</ReactMarkdown>
          </div>
        )}
        {!summary.data && !summary.isPending && !summary.isError && (
          <p className="text-sm text-neutral-500">
            Pick a period and hit Generate — the coach reviews your last {days} days.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
