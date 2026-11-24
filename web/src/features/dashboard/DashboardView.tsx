import { useQuery } from "@tanstack/react-query";
import { getActivities, getDailyHealth, getProfile, listGoals, listPlans } from "@vcoach/shared";
import { Badge } from "../../components/ui/badge";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { MetricChart, BarChart } from "../../components/charts";
import { SummaryCard } from "./SummaryCard";
import { cn, formatDate, formatNumber } from "../../lib/utils";

const WINDOW_DAYS = 30;

export function DashboardView() {
  const profile = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const goals = useQuery({ queryKey: ["goals"], queryFn: listGoals });
  const plans = useQuery({ queryKey: ["plans"], queryFn: listPlans });
  const health = useQuery({ queryKey: ["health", WINDOW_DAYS], queryFn: () => getDailyHealth(WINDOW_DAYS) });
  const activities = useQuery({
    queryKey: ["activities", WINDOW_DAYS],
    queryFn: () => getActivities(WINDOW_DAYS),
  });

  const activePlan = plans.data?.find((plan) => plan.status === "active");
  const primaryGoal = goals.data?.find((goal) => goal.isPrimary && goal.status === "active");
  const derived = profile.data?.derived;

  const rows = health.data ?? [];
  const last = rows.at(-1);
  const chartPoints = (pick: (row: (typeof rows)[number]) => number | null) =>
    rows.map((row) => ({ date: row.day, value: pick(row) }));

  const stepBars = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(Date.now() - (13 - i) * 86400_000).toISOString().slice(0, 10);
    const row = rows.find((entry) => entry.day === date);
    return { label: date.slice(5), value: row?.steps ?? null };
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-8">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {primaryGoal
              ? `Training towards ${primaryGoal.activityType === "run" ? `${primaryGoal.targetValue} km run` : primaryGoal.targetValue}`
              : "No primary goal yet — tell the coach what you're aiming for."}
          </p>
        </div>
        {activePlan && <Badge variant="success">plan v{activePlan.version} · active</Badge>}
      </header>

      <SummaryCard />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Sleep score" value={fmt(last?.sleepScore)} sub={last ? formatDate(last.day) : undefined} />
        <StatCard label="Sleep" value={last?.sleepHours != null ? `${formatNumber(last.sleepHours)} h` : "—"} />
        <StatCard label="HRV" value={last?.hrvMs != null ? `${last.hrvMs} ms` : "—"} />
        <StatCard label="Resting HR" value={last?.restingHr != null ? `${last.restingHr} bpm` : "—"} />
        <StatCard label="Body battery" value={last?.bodyBattery != null ? `${last.bodyBattery}` : "—"} />
        <StatCard label="Steps" value={fmt(last?.steps, 0)} />
        <StatCard label="Weight" value={last?.weightKg != null ? `${formatNumber(last.weightKg)} kg` : "—"} />
        <StatCard label="VO₂max" value={derived?.vo2max != null ? formatNumber(derived.vo2max) : "—"}
          sub={derived?.heartRate ? `max HR ${derived.heartRate.maxHeartRate}` : undefined} />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardTitle className="text-sm">Sleep score</CardTitle>
          <CardDescription>Last {WINDOW_DAYS} days</CardDescription>
          <CardContent>
            <MetricChart data={chartPoints((row) => row.sleepScore)} color="rgb(129 140 248)" />
          </CardContent>
        </Card>
        <Card>
          <CardTitle className="text-sm">HRV</CardTitle>
          <CardDescription>Overnight average, ms</CardDescription>
          <CardContent>
            <MetricChart data={chartPoints((row) => row.hrvMs)} color="rgb(52 211 153)" />
          </CardContent>
        </Card>
        <Card>
          <CardTitle className="text-sm">Body battery</CardTitle>
          <CardDescription>End-of-day charge</CardDescription>
          <CardContent>
            <MetricChart data={chartPoints((row) => row.bodyBattery)} color="rgb(251 191 36)" />
          </CardContent>
        </Card>
        <Card>
          <CardTitle className="text-sm">Steps</CardTitle>
          <CardDescription>Last 14 days</CardDescription>
          <CardContent>
            <BarChart data={stepBars} color="rgb(56 189 248)" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardTitle>Weekly run volume</CardTitle>
        <CardDescription>Last four weeks</CardDescription>
        <CardContent>
          {derived?.weeklyVolumes?.length ? (
            <div className="flex h-32 items-end gap-3">
              {derived.weeklyVolumes.map((week) => {
                const max = Math.max(...derived.weeklyVolumes.map((w) => w.distanceKm), 1);
                return (
                  <div key={week.week} className="flex w-14 flex-col items-center gap-1">
                    <div
                      className="w-full rounded-t bg-emerald-700/70"
                      style={{ height: `${Math.max((week.distanceKm / max) * 100, 4)}%` }}
                    />
                    <span className="text-xs text-neutral-500">{formatNumber(week.distanceKm, 0)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">No runs synced yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardTitle>Activities</CardTitle>
        <CardDescription>Last {WINDOW_DAYS} days</CardDescription>
        <CardContent className="space-y-2">
          {activities.data?.length ? (
            activities.data.map((activity) => (
              <div
                key={activity.id}
                className="flex items-center justify-between rounded-lg border border-neutral-800 bg-neutral-900/50 px-3 py-2"
              >
                <div>
                  <p className="text-sm text-neutral-200">
                    <span className="font-medium capitalize">{activity.sport.replace(/_/g, " ")}</span>
                    {activity.distanceM ? ` · ${formatNumber(activity.distanceM / 1000)} km` : ""}
                    {` · ${Math.round(activity.durationSec / 60)} min`}
                  </p>
                  <p className="text-xs text-neutral-500">{formatDate(activity.startTime)}</p>
                </div>
                <div className="text-right text-xs text-neutral-400">
                  {activity.avgHr ? <p>{activity.avgHr} bpm avg</p> : null}
                  {activity.vo2max ? <p>VO₂ {formatNumber(activity.vo2max)}</p> : null}
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-neutral-500">No activities in the last {WINDOW_DAYS} days.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card className={cn("p-4")}>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-neutral-600">{sub}</p>}
    </Card>
  );
}

function fmt(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined ? "—" : formatNumber(value, digits);
}
