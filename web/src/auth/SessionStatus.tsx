import { useQuery } from "@tanstack/react-query";
import { getAuthSession, type AuthSession } from "@vcoach/shared";
import { formatDate } from "../lib/utils";
import { useAuth } from "./AuthProvider";

function useAuthSession() {
  const auth = useAuth();
  return useQuery({
    queryKey: ["auth-session"],
    queryFn: getAuthSession,
    enabled: auth.enabled && auth.status === "authenticated",
    staleTime: 30_000,
    retry: false,
  });
}

function entitlementLabel(session: AuthSession): string {
  switch (session.entitlement) {
    case "trialing":
      return `Trial ends ${formatDate(session.trialEndsAt)}`;
    case "active":
      return "Full access";
    case "past_due":
    case "grace":
      return "Payment needs attention";
    case "suspended":
      return "Access suspended";
    case "expired":
      return "Trial ended";
  }
}

export function SessionPanel() {
  const auth = useAuth();
  const session = useAuthSession();
  if (!auth.enabled || auth.status !== "authenticated") return null;

  return (
    <div className="mx-2 mb-4 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-left">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#789584]">Your access</p>
      <p className="mt-1 text-sm font-medium text-white">
        {session.isPending ? "Checking access…" : session.data ? entitlementLabel(session.data) : "Access unavailable"}
      </p>
      <button
        type="button"
        onClick={auth.logout}
        className="mt-2 text-xs font-semibold text-[#c2d2c8] underline-offset-4 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt"
      >
        Sign out
      </button>
    </div>
  );
}

export function AccessNotice() {
  const session = useAuthSession();
  const entitlement = session.data?.entitlement;
  if (entitlement !== "expired" && entitlement !== "suspended") return null;

  return (
    <div role="status" className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 sm:px-6">
      <span className="font-semibold">Coaching is paused.</span>{" "}
      {entitlement === "expired" ? "Your trial has ended." : "This account is suspended."}{" "}
      Coaching and training endpoints remain paused until access is restored.
    </div>
  );
}
