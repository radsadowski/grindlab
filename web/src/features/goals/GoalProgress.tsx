import { useQuery } from "@tanstack/react-query";
import { getGoalProgress } from "@vcoach/shared";
import { formatNumber } from "../../lib/utils";

const metricsClass = "grid grid-cols-1 gap-3 sm:grid-cols-3";

export function GoalProgress({ goalId }: { goalId: string }) {
  const progress = useQuery({
    queryKey: ["goal-progress", goalId],
    queryFn: () => getGoalProgress(goalId),
  });

  if (progress.isPending) return <p role="status" className="rounded-xl bg-canvas/70 p-4 text-sm text-muted">Loading progress…</p>;
  if (progress.isError || !progress.data) return null;

  const data = progress.data;

  if (data.run) {
    const run = data.run;
    return (
      <div className={metricsClass}>
        <Metric label="Longest run (30d)" value={`${formatNumber(run.longestRunKm)} km`} />
        <Metric label="Best pace (30d)" value={run.bestPaceSecPerKm ? formatPace(run.bestPaceSecPerKm) : "—"} />
        <Metric label="This week" value={`${formatNumber(run.weeklyVolumes.at(-1)?.distanceKm ?? null)} km`} />
      </div>
    );
  }

  if (data.climb) {
    const climb = data.climb;
    return (
      <div className={metricsClass}>
        <Metric label="Hardest sent (30d)" value={climb.hardestSent || "—"} />
        <Metric label="Gap to target" value={climb.rankGap === 0 ? "at target!" : `${climb.rankGap} grade${climb.rankGap === 1 ? "" : "s"}`} />
        <Metric label="Sessions (30d)" value={`${climb.sessions30d} · ${climb.attempts30d} attempts`} />
      </div>
    );
  }

  return null;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line/70 bg-canvas/65 px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className="mt-1.5 font-display text-2xl font-semibold leading-none text-ink tabular-nums">{value}</p>
    </div>
  );
}

function formatPace(secondsPerKm: number): string {
  const minutes = Math.floor(secondsPerKm / 60);
  const seconds = Math.round(secondsPerKm % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")} /km`;
}
