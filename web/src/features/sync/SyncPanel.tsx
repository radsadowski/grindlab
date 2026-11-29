import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSyncStatus, syncNow } from "@vcoach/shared";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icons";
import { cn, formatDate } from "../../lib/utils";

export function SyncPanel() {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["sync-status"], queryFn: getSyncStatus, refetchInterval: 60_000 });

  const sync = useMutation({
    mutationFn: syncNow,
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const hasError = status.data?.sources.some((source) => source.lastError);
  const lastSync = status.data?.sources
    .map((source) => source.lastSyncedAt)
    .filter(Boolean)
    .sort()
    .at(-1);

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.055] p-4 text-white" aria-label="Garmin synchronization">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className={cn("size-2 shrink-0 rounded-full", status.data ? (hasError ? "bg-amber-400" : "bg-volt") : "bg-[#789584]")} aria-hidden="true" />
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#c2d2c8]">Garmin sync</p>
        </div>
        <Button size="sm" onClick={() => sync.mutate()} disabled={sync.isPending} className="px-3 text-xs">
          <Icon name="sync" className={cn("size-3.5", sync.isPending && "animate-spin")} />{sync.isPending ? "Syncing…" : "Sync now"}
        </Button>
      </div>
      <p className="mt-3 break-words text-[11px] leading-5 text-[#9eb7a7]">
        {hasError ? "Last error: " : "Last sync: "}
        <span className={cn("font-medium", hasError ? "text-amber-300" : "text-[#c2d2c8]")}>
          {hasError
            ? (status.data?.sources.find((source) => source.lastError)?.lastError ?? "unknown")
            : formatDate(lastSync ?? null)}
        </span>
      </p>
      <div aria-live="polite">
        {sync.data && (sync.data.errors?.length ?? 0) > 0 ? (
          <p className="mt-2 text-[11px] leading-5 text-amber-300">{sync.data.errors?.join("; ")}</p>
        ) : null}
        {sync.data && (sync.data.errors?.length ?? 0) === 0 ? (
          <p className="mt-2 text-[11px] leading-5 text-volt">Synced {sync.data.activitiesSynced} activities, {sync.data.healthDaysSynced} health days.</p>
        ) : null}
      </div>
    </section>
  );
}
