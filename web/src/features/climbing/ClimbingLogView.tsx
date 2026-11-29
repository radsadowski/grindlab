import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createClimbingSession, deleteClimbingSession, listClimbingSessions } from "@vcoach/shared";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { Icon } from "../../components/ui/icons";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { PageHeader } from "../../components/ui/page-header";
import { Select } from "../../components/ui/select";
import { formatDate } from "../../lib/utils";

export function ClimbingLogView() {
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: ["climbing-sessions"], queryFn: () => listClimbingSessions() });

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [venue, setVenue] = useState("");
  const [discipline, setDiscipline] = useState("boulder");
  const [hardestSent, setHardestSent] = useState("");
  const [hardestAttempted, setHardestAttempted] = useState("");
  const [attempts, setAttempts] = useState("0");
  const [rpe, setRpe] = useState("");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: createClimbingSession,
    onSuccess: () => {
      setError(null);
      setVenue("");
      setHardestSent("");
      setHardestAttempted("");
      setAttempts("0");
      setRpe("");
      queryClient.invalidateQueries({ queryKey: ["climbing-sessions"] });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "failed to log session"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteClimbingSession(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["climbing-sessions"] }),
  });

  const submit = () => {
    create.mutate({
      sessionDate: date,
      venue: venue || undefined,
      discipline: discipline as "boulder" | "lead",
      hardestSent,
      hardestAttempted: hardestAttempted || hardestSent,
      attempts: attempts ? Number(attempts) : undefined,
      rpe: rpe ? Number(rpe) : undefined,
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <PageHeader
        eyebrow="Climbing journal"
        title="Small sessions. Big sends."
        description="Manual sessions — the source for boulder and lead goal progress."
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Card>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ember">Add to the journey</p>
              <CardTitle className="mt-2 text-3xl">Log a session</CardTitle>
              <CardDescription>Capture the work while the details are still fresh.</CardDescription>
            </div>
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-volt/55 text-pine"><Icon name="climbing" /></span>
          </div>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="date">Date</Label><Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="venue">Venue</Label><Input id="venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="gym / board" /></div>
            <div className="space-y-1.5">
              <Label htmlFor="discipline">Discipline</Label>
              <Select id="discipline" value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
                <option value="boulder">Boulder</option><option value="lead">Lead</option>
              </Select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="sent">Hardest sent</Label><Input id="sent" value={hardestSent} onChange={(e) => setHardestSent(e.target.value)} placeholder="6B" /></div>
            <div className="space-y-1.5"><Label htmlFor="attempted">Hardest attempted</Label><Input id="attempted" value={hardestAttempted} onChange={(e) => setHardestAttempted(e.target.value)} placeholder="6B+" /></div>
            <div className="space-y-1.5"><Label htmlFor="attempts">Attempts</Label><Input id="attempts" type="number" min={0} value={attempts} onChange={(e) => setAttempts(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="rpe">RPE (1–10)</Label><Input id="rpe" type="number" min={1} max={10} value={rpe} onChange={(e) => setRpe(e.target.value)} /></div>
            <div className="border-t border-line pt-4 sm:col-span-2 sm:flex sm:items-center sm:justify-between">
              <p className="mb-3 text-xs leading-5 text-subtle sm:mb-0">Hardest sent is required. Everything else adds context.</p>
              <Button onClick={submit} disabled={create.isPending || !hardestSent}>
                <Icon name="plus" className="size-4" />{create.isPending ? "Saving…" : "Log session"}
              </Button>
            </div>
          </CardContent>
          {error ? <CardContent><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p></CardContent> : null}
        </Card>

        <Card>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ember">Proof of work</p>
          <CardTitle className="mt-2 text-3xl">Sessions</CardTitle>
          <CardDescription>Your latest time on the wall, at a glance.</CardDescription>
          <CardContent className="space-y-2.5">
            {sessions.data?.length ? (
              sessions.data.map((session) => (
                <article key={session.id} className="rounded-xl border border-line/80 bg-canvas/55 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{formatDate(session.sessionDate)}</p>
                      {session.venue ? <p className="mt-0.5 text-xs text-muted">{session.venue}</p> : null}
                    </div>
                    <Badge variant={session.discipline === "boulder" ? "info" : "default"}>{session.discipline}</Badge>
                  </div>
                  <div className="mt-3 flex flex-col gap-3 border-t border-line/70 pt-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-sm text-muted">Sent <span className="font-display text-2xl font-semibold text-pine">{session.hardestSent}</span>{session.hardestAttempted !== session.hardestSent ? ` · tried ${session.hardestAttempted}` : ""}</p>
                      <p className="mt-1 text-xs tabular-nums text-subtle">{session.attempts} attempts{session.rpe ? ` · RPE ${session.rpe}` : ""}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => remove.mutate(session.id)}>Delete</Button>
                  </div>
                </article>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-canvas/60 p-8 text-center">
                <Icon name="climbing" className="mx-auto size-7 text-subtle" />
                <p className="mt-3 text-sm text-muted">No sessions logged yet.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
