import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { getActivities, getDailyHealth, getProfile, listGoals, listPlans } from "@vcoach/shared";
import { BarChart, MetricChart } from "../../components/charts";
import { Badge } from "../../components/ui/badge";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { Icon } from "../../components/ui/icons";
import { PageHeader } from "../../components/ui/page-header";
import { formatDate, formatNumber } from "../../lib/utils";
import { SummaryCard } from "./SummaryCard";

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
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <PageHeader
        eyebrow="Dashboard"
        title="Your training, at a glance."
        description="The signal behind your training — recovery, consistency, and momentum in one place."
      />

      <section className="relative isolate overflow-hidden rounded-[28px] bg-pine px-6 py-7 text-white shadow-lift sm:px-8 sm:py-9" aria-labelledby="current-direction">
        <div className="pointer-events-none absolute -right-20 -top-36 -z-10 size-[26rem] rounded-full border-[48px] border-white/[0.035]" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-48 right-24 -z-10 size-80 rounded-full border-[32px] border-volt/[0.055]" aria-hidden="true" />
        <div className="relative flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-volt" aria-hidden="true" />
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-volt">Current direction</p>
            </div>
            <h2 id="current-direction" className="text-balance font-display text-4xl font-semibold leading-[0.98] tracking-[-0.02em] sm:text-5xl">
              {primaryGoal ? goalLabel(primaryGoal) : "Every strong block starts with a goal."}
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-6 text-[#c2d2c8] sm:text-base">
              {primaryGoal
                ? "Your coach is aligning the plan, recovery, and everyday work around this target."
                : "Tell your coach what you're aiming for and turn the next conversation into a focused training plan."}
            </p>
            <Link to="/chat" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full text-sm font-semibold text-volt underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt">
              Talk to your coach <Icon name="arrow" className="size-4" />
            </Link>
          </div>
          <div className="shrink-0 border-t border-white/15 pt-5 md:border-l md:border-t-0 md:pl-7 md:pt-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9eb7a7]">Active plan</p>
            {activePlan ? (
              <>
                <p className="mt-1 font-display text-5xl font-semibold leading-none text-volt">v{activePlan.version}</p>
                <Badge variant="success" className="mt-3 border-white/15 bg-white/10 text-white">In progress</Badge>
              </>
            ) : (
              <p className="mt-2 max-w-32 text-sm font-medium text-white">Not created yet</p>
            )}
          </div>
        </div>
      </section>

      <SummaryCard />

      <section aria-labelledby="recovery-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ember">Daily signal</p>
            <h2 id="recovery-heading" className="mt-1 font-display text-3xl font-semibold tracking-tight">Recovery & readiness</h2>
          </div>
          {last ? <p className="text-right text-xs font-medium text-muted">{formatDate(last.day)}</p> : null}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Sleep score" value={fmt(last?.sleepScore)} />
          <StatCard label="Sleep" value={last?.sleepHours != null ? `${formatNumber(last.sleepHours)} h` : "—"} />
          <StatCard label="HRV" value={last?.hrvMs != null ? `${last.hrvMs} ms` : "—"} />
          <StatCard label="Resting HR" value={last?.restingHr != null ? `${last.restingHr} bpm` : "—"} />
          <StatCard label="Body battery" value={fmt(last?.bodyBattery)} />
          <StatCard label="Steps" value={fmt(last?.steps, 0)} />
          <StatCard label="Weight" value={last?.weightKg != null ? `${formatNumber(last.weightKg)} kg` : "—"} />
          <StatCard
            label="VO₂max"
            value={derived?.vo2max != null ? formatNumber(derived.vo2max) : "—"}
            sub={derived?.heartRate ? `max HR ${derived.heartRate.maxHeartRate}` : undefined}
          />
        </div>
      </section>

      <section aria-labelledby="trends-heading">
        <div className="mb-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ember">The bigger picture</p>
          <h2 id="trends-heading" className="mt-1 font-display text-3xl font-semibold tracking-tight">Trends, not guesses</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardTitle>Sleep score</CardTitle>
            <CardDescription>Last {WINDOW_DAYS} days</CardDescription>
            <CardContent><MetricChart label="Sleep score over the last 30 days" data={chartPoints((row) => row.sleepScore)} color="#687fba" /></CardContent>
          </Card>
          <Card>
            <CardTitle>HRV</CardTitle>
            <CardDescription>Overnight average · milliseconds</CardDescription>
            <CardContent><MetricChart label="HRV over the last 30 days" data={chartPoints((row) => row.hrvMs)} color="#31936b" /></CardContent>
          </Card>
          <Card>
            <CardTitle>Body battery</CardTitle>
            <CardDescription>End-of-day charge</CardDescription>
            <CardContent><MetricChart label="Body battery over the last 30 days" data={chartPoints((row) => row.bodyBattery)} color="#cf8a2d" /></CardContent>
          </Card>
          <Card>
            <CardTitle>Steps</CardTitle>
            <CardDescription>Last 14 days</CardDescription>
            <CardContent><BarChart label="Steps over the last 14 days" data={stepBars} color="#4e879f" /></CardContent>
          </Card>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <Card>
          <div className="flex items-start justify-between gap-4">
            <div>
              <CardTitle>Weekly run volume</CardTitle>
              <CardDescription>Last four weeks · kilometres</CardDescription>
            </div>
            <span className="grid size-10 place-items-center rounded-xl bg-volt/55 text-pine"><Icon name="goals" /></span>
          </div>
          <CardContent>
            {derived?.weeklyVolumes?.length ? (
              <div className="flex h-40 items-stretch gap-2 sm:gap-3">
                {derived.weeklyVolumes.map((week) => {
                  const max = Math.max(...derived.weeklyVolumes.map((item) => item.distanceKm), 1);
                  return (
                    <div key={week.week} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
                      <span className="text-xs font-semibold tabular-nums text-ink">{formatNumber(week.distanceKm, 0)}</span>
                      <div className="flex h-24 w-full items-end overflow-hidden rounded-t-lg rounded-b-sm bg-canvas">
                        <div className="w-full rounded-t-lg bg-pine-light transition-[height] duration-200" style={{ height: `${Math.max((week.distanceKm / max) * 100, 4)}%` }} />
                      </div>
                      <span className="max-w-full truncate text-[9px] font-semibold uppercase tracking-wide text-subtle">{week.week}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-line bg-canvas/60 p-6 text-center text-sm text-muted">No runs synced yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardTitle>Recent activities</CardTitle>
          <CardDescription>Last {WINDOW_DAYS} days · the work behind the numbers</CardDescription>
          <CardContent className="space-y-2.5">
            {activities.data?.length ? (
              activities.data.map((activity) => (
                <div key={activity.id} className="flex items-center gap-3 rounded-xl border border-line/80 bg-canvas/55 px-3.5 py-3 transition-[border-color,background-color] duration-150 hover:border-pine/20 hover:bg-canvas">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-pine font-display text-sm font-semibold uppercase tracking-wide text-volt" aria-hidden="true">
                    {activity.sport.slice(0, 2)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold capitalize text-ink">{activity.sport.replace(/_/g, " ")}</p>
                    <p className="mt-0.5 text-xs tabular-nums text-muted">
                      {activity.distanceM ? `${formatNumber(activity.distanceM / 1000)} km · ` : ""}
                      {Math.round(activity.durationSec / 60)} min · {formatDate(activity.startTime)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-xs font-medium tabular-nums text-muted">
                    {activity.avgHr ? <p>{activity.avgHr} bpm avg</p> : null}
                    {activity.vo2max ? <p>VO₂ {formatNumber(activity.vo2max)}</p> : null}
                  </div>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-line bg-canvas/60 p-6 text-center text-sm text-muted">No activities in the last {WINDOW_DAYS} days.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="relative overflow-hidden p-4 sm:p-4">
      <span className="absolute inset-y-4 left-0 w-0.5 rounded-full bg-volt" aria-hidden="true" />
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">{label}</p>
      <p className="mt-2 break-words font-display text-3xl font-semibold leading-none tracking-tight text-ink tabular-nums sm:text-4xl">{value}</p>
      {sub ? <p className="mt-2 text-[11px] font-medium text-subtle">{sub}</p> : null}
    </Card>
  );
}

function goalLabel(goal: { activityType: string; targetValue: string }): string {
  if (goal.activityType === "run") return `Your next finish line: ${goal.targetValue} km.`;
  if (goal.activityType === "boulder") return `Your next send: ${goal.targetValue} boulder.`;
  return `Your next send: ${goal.targetValue} lead route.`;
}

function fmt(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined ? "—" : formatNumber(value, digits);
}
