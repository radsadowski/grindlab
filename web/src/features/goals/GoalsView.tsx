import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { deleteGoal, listGoals, updateGoal } from "@vcoach/shared";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { Icon } from "../../components/ui/icons";
import { PageHeader } from "../../components/ui/page-header";
import { cn, formatDate } from "../../lib/utils";
import { GoalProgress } from "./GoalProgress";

export function GoalsView() {
  const queryClient = useQueryClient();
  const goals = useQuery({ queryKey: ["goals"], queryFn: listGoals });

  const setPrimary = useMutation({
    mutationFn: (goalId: string) => updateGoal(goalId, { isPrimary: true }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const remove = useMutation({
    mutationFn: (goalId: string) => deleteGoal(goalId),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const active = goals.data?.filter((goal) => goal.status === "active") ?? [];
  const past = goals.data?.filter((goal) => goal.status !== "active") ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <PageHeader
        eyebrow="Target board"
        title="A goal worth training for."
        description="Created by the coach through chat; one primary goal drives your plan."
      />

      {active.length === 0 ? (
        <Card className="flex flex-col items-start gap-5 border-dashed bg-surface/60 py-8 sm:flex-row sm:items-center sm:py-10">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-volt/55 text-pine"><Icon name="goals" className="size-7" /></span>
          <div className="flex-1">
            <CardTitle>No active goals</CardTitle>
            <CardDescription>Tell the coach what you want to achieve and give the next training block a clear direction.</CardDescription>
          </div>
          <Link to="/chat" className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-pine transition-colors hover:bg-volt/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine/35">
            Set a goal with the coach <Icon name="arrow" className="size-4" />
          </Link>
        </Card>
      ) : null}

      <div className="space-y-5">
        {active.map((goal) => (
          <Card key={goal.id} className={cn("relative overflow-hidden", goal.isPrimary && "border-pine/25 shadow-lift")}>
            {goal.isPrimary ? <span className="absolute inset-x-0 top-0 h-1 bg-volt" aria-hidden="true" /> : null}
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="mb-2 flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", goal.isPrimary ? "bg-ember" : "bg-line")} aria-hidden="true" />
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">{goal.isPrimary ? "Your north star" : "Active ambition"}</p>
                </div>
                <CardTitle className="flex flex-wrap items-center gap-3 text-3xl sm:text-4xl">
                  {goalLabel(goal)}
                  {goal.isPrimary ? <Badge variant="info">primary</Badge> : null}
                </CardTitle>
                <CardDescription>
                  {goal.targetDate ? `Target: ${formatDate(goal.targetDate)}` : "No deadline set"}
                  {goal.notes ? ` · ${goal.notes}` : ""}
                </CardDescription>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {!goal.isPrimary ? (
                  <Button size="sm" variant="outline" onClick={() => setPrimary.mutate(goal.id)}>Make primary</Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => remove.mutate(goal.id)}>Delete</Button>
              </div>
            </div>
            <CardContent>
              <GoalProgress goalId={goal.id} />
            </CardContent>
          </Card>
        ))}
      </div>

      {past.length > 0 ? (
        <Card className="bg-surface/60 shadow-none">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ember">The journey so far</p>
          <CardTitle className="mt-2">History</CardTitle>
          <CardContent className="divide-y divide-line space-y-0">
            {past.map((goal) => (
              <div key={goal.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="min-w-0 font-medium text-muted">{goalLabel(goal)}</span>
                <Badge variant={goal.status === "achieved" ? "success" : "warning"}>{goal.status}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function goalLabel(goal: { activityType: string; targetValue: string }): string {
  if (goal.activityType === "run") return `${goal.targetValue} km run`;
  if (goal.activityType === "boulder") return `${goal.targetValue} boulder`;
  return `${goal.targetValue} lead route`;
}
