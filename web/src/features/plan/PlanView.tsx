import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { archivePlan, getPlan, listPlans } from "@vcoach/shared";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { Icon } from "../../components/ui/icons";
import { PageHeader } from "../../components/ui/page-header";
import { formatDate } from "../../lib/utils";

const statusVariant = {
  planned: "default",
  completed: "success",
  missed: "danger",
  skipped: "warning",
} as const;

export function PlanView() {
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: ["plans"], queryFn: listPlans });
  const activePlan = plans.data?.find((plan) => plan.status === "active");
  const plan = useQuery({
    queryKey: ["plan", activePlan?.id],
    queryFn: () => getPlan(activePlan!.id),
    enabled: !!activePlan,
  });

  const archive = useMutation({
    mutationFn: (planId: string) => archivePlan(planId),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <PageHeader
        eyebrow="Training architecture"
        title="The road to your next goal."
        description="Created and adapted by the coach through chat — chat is the only editor."
        actions={activePlan ? (
          <Button variant="destructive" size="sm" onClick={() => archive.mutate(activePlan.id)}>
            Archive plan
          </Button>
        ) : undefined}
      />

      {!activePlan ? (
        <Card className="flex flex-col items-start gap-5 border-dashed bg-surface/60 py-8 sm:flex-row sm:items-center sm:py-10">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-volt/55 text-pine"><Icon name="plan" className="size-7" /></span>
          <div className="flex-1">
            <CardTitle>No active plan</CardTitle>
            <CardDescription>Ask the coach in chat — “Build me a 12-week plan for my goal.”</CardDescription>
          </div>
          <Link to="/chat" className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-pine transition-colors hover:bg-volt/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine/35">
            Start a conversation <Icon name="arrow" className="size-4" />
          </Link>
        </Card>
      ) : null}

      {plan.data ? (
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="flex flex-col gap-4 bg-pine p-5 text-white sm:flex-row sm:items-start sm:justify-between sm:p-6">
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-volt">Current training block</p>
              <CardTitle className="text-3xl text-white sm:text-4xl">{plan.data.title}</CardTitle>
              <CardDescription className="text-[#c2d2c8]">
                v{plan.data.version} · since {formatDate(plan.data.createdAt)}
                {plan.data.notes ? ` · ${plan.data.notes}` : ""}
              </CardDescription>
            </div>
            <Badge variant="success" className="w-fit border-white/15 bg-white/10 text-white">active</Badge>
          </div>
          <CardContent className="space-y-5 p-4 sm:p-6">
            {plan.data.weeks.map((week) => (
              <section key={week.id} className="rounded-2xl border border-line bg-canvas/45 p-4 sm:p-5" aria-labelledby={`week-${week.id}`}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-baseline gap-3">
                    <span className="font-display text-3xl font-semibold leading-none text-ember tabular-nums">{String(week.weekNumber).padStart(2, "0")}</span>
                    <h4 id={`week-${week.id}`} className="font-display text-2xl font-semibold text-ink">
                      Week {week.weekNumber}{week.focus ? ` · ${week.focus}` : ""}
                    </h4>
                  </div>
                  <p className="text-xs font-medium text-muted">Starts {formatDate(week.startDate)}</p>
                </div>
                <div className="mt-4 space-y-2.5">
                  {week.sessions.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-5 text-center text-sm text-muted">Rest week. Recovery is part of the work.</p>
                  ) : null}
                  {week.sessions.map((session) => (
                    <article key={session.id} className="flex flex-col gap-3 rounded-xl border border-line/80 bg-surface px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold capitalize text-ink">
                          {session.sport}<span className="font-normal text-muted"> · {session.sessionType}</span>
                          {session.targetDistanceKm ? <span className="font-normal tabular-nums text-muted"> · {session.targetDistanceKm} km</span> : null}
                          {session.targetDurationMin ? <span className="font-normal tabular-nums text-muted"> · {session.targetDurationMin} min</span> : null}
                        </p>
                        {session.description ? <p className="mt-1.5 text-sm leading-5 text-muted">{session.description}</p> : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                        <Badge variant={statusVariant[session.status] ?? "default"}>{session.status}</Badge>
                        <p className="text-[11px] font-medium tabular-nums text-subtle">{formatDate(session.plannedDate)}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {(plans.data?.length ?? 0) > 1 ? (
        <Card className="bg-surface/60 shadow-none">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ember">Previous blocks</p>
          <CardTitle className="mt-2">History</CardTitle>
          <CardContent className="divide-y divide-line space-y-0">
            {plans.data
              ?.filter((version) => version.status === "archived")
              .map((version) => (
                <div key={version.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <span className="min-w-0 font-medium text-muted">v{version.version} · {version.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-subtle">{formatDate(version.createdAt)}</span>
                </div>
              ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
