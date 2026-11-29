import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getProfile, updateProfile } from "@vcoach/shared";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "../../components/ui/card";
import { Icon } from "../../components/ui/icons";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { PageHeader } from "../../components/ui/page-header";
import { Select } from "../../components/ui/select";
import { formatNumber } from "../../lib/utils";

export function ProfileView() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["profile"], queryFn: getProfile });

  const [birthYear, setBirthYear] = useState("");
  const [sex, setSex] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [runningExperience, setRunningExperience] = useState("");
  const [climbingExperience, setClimbingExperience] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile.data) {
      setBirthYear(profile.data.birthYear?.toString() ?? "");
      setSex(profile.data.sex ?? "");
      setWeightKg(profile.data.weightKg?.toString() ?? "");
      setRunningExperience(profile.data.runningExperience ?? "");
      setClimbingExperience(profile.data.climbingExperience ?? "");
    }
  }, [profile.data]);

  const save = useMutation({
    mutationFn: updateProfile,
    onSuccess: () => {
      setSaved(true);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => {
      setSaved(false);
      setError(err instanceof Error ? err.message : "failed to save");
    },
  });

  const submit = () => {
    save.mutate({
      birthYear: birthYear ? Number(birthYear) : undefined,
      sex: (sex || undefined) as never,
      weightKg: weightKg ? Number(weightKg) : undefined,
      runningExperience: (runningExperience || undefined) as never,
      climbingExperience: (climbingExperience || undefined) as never,
    });
  };

  const derived = profile.data?.derived;

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <PageHeader
        eyebrow="Athlete profile"
        title="Built around you."
        description="Manual basics; everything else is derived from your Garmin data."
      />

      <Card>
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-volt/55 text-pine"><Icon name="profile" /></span>
          <div>
            <CardTitle className="text-3xl">The basics</CardTitle>
            <CardDescription>The coach uses these to calibrate training advice.</CardDescription>
          </div>
        </div>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="birthYear">Birth year</Label><Input id="birthYear" type="number" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="sex">Sex</Label>
            <Select id="sex" value={sex} onChange={(e) => setSex(e.target.value)}>
              <option value="">—</option><option value="male">male</option><option value="female">female</option><option value="other">other</option>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="weight">Weight (kg)</Label><Input id="weight" type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="running">Running experience</Label>
            <Select id="running" value={runningExperience} onChange={(e) => setRunningExperience(e.target.value)}>
              <option value="">—</option><option value="beginner">beginner</option><option value="intermediate">intermediate</option><option value="advanced">advanced</option>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="climbing">Climbing experience</Label>
            <Select id="climbing" value={climbingExperience} onChange={(e) => setClimbingExperience(e.target.value)}>
              <option value="">—</option><option value="beginner">beginner</option><option value="intermediate">intermediate</option><option value="advanced">advanced</option>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4 sm:col-span-2">
            <Button onClick={submit} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save profile"}</Button>
            {saved ? <p role="status" className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><Icon name="check" className="size-4" /> Saved</p> : null}
          </div>
        </CardContent>
        {error ? <CardContent><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p></CardContent> : null}
      </Card>

      <Card variant="soft">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ember">Connected intelligence</p>
            <CardTitle className="mt-2 text-3xl">From Garmin</CardTitle>
            <CardDescription>Derived from synced activities and daily health.</CardDescription>
          </div>
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-pine text-volt"><Icon name="sync" /></span>
        </div>
        <CardContent className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <Derived label="Max HR" value={derived?.heartRate ? `${derived.heartRate.maxHeartRate} bpm` : null} />
          <Derived label="Resting HR" value={derived?.heartRate ? `${derived.heartRate.restingHr} bpm` : null} />
          <Derived label="VO₂max" value={derived?.vo2max ? formatNumber(derived.vo2max) : null} />
          <Derived label="Longest run (30d)" value={derived?.longestRunKm ? `${formatNumber(derived.longestRunKm)} km` : null} />
        </CardContent>
      </Card>
    </div>
  );
}

function Derived({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-xl border border-pine/8 bg-surface/75 px-3.5 py-4">
      <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className="mt-2 break-words font-display text-2xl font-semibold leading-none text-ink tabular-nums">{value ?? "—"}</p>
    </div>
  );
}
