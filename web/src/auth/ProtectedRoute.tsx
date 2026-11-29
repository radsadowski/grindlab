import { useEffect, useRef, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthProvider";

export function ProtectedRoute() {
  const auth = useAuth();
  const location = useLocation();
  const started = useRef(false);

  useEffect(() => {
    if (!auth.enabled || auth.status !== "unauthenticated" || started.current) return;
    started.current = true;
    void auth.login(`${location.pathname}${location.search}${location.hash}`);
  }, [auth, location.hash, location.pathname, location.search]);

  if (!auth.enabled || auth.status === "authenticated" || auth.status === "disabled") {
    return <Outlet />;
  }

  if (auth.status === "unauthenticated") {
    return (
      <AuthShell>
        <p className="text-sm text-muted">Redirecting to secure sign-in…</p>
        {auth.error ? <p className="mt-3 text-sm text-red-300">{auth.error}</p> : null}
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <p role="status" className="text-sm text-muted">
        Checking your session…
      </p>
    </AuthShell>
  );
}

export function LoginView() {
  const auth = useAuth();

  if (auth.status === "authenticated") {
    return <Navigate to="/" replace />;
  }

  return (
    <AuthShell>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#789584]">Your training, protected</p>
      <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-white">Sign in to GrindLab</h1>
      <p className="mt-3 max-w-sm text-sm leading-6 text-[#c2d2c8]">
        Use the secure GrindLab sign-in to open your training journal and coach.
      </p>
      {auth.enabled ? (
        <button
          type="button"
          onClick={() => void auth.login("/")}
          className="mt-7 inline-flex h-11 items-center justify-center rounded-full bg-volt px-6 text-sm font-semibold text-pine transition-[background-color,scale] duration-150 hover:bg-[#e3fb9a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt focus-visible:ring-offset-2 focus-visible:ring-offset-pine active:scale-[0.96]"
        >
          Continue to sign in
        </button>
      ) : (
        <a
          href="/"
          className="mt-7 inline-flex h-11 items-center justify-center rounded-full border border-white/20 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt"
        >
          Continue in development mode
        </a>
      )}
      {auth.error ? <p className="mt-4 text-sm text-red-300">{auth.error}</p> : null}
    </AuthShell>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-pine px-5 py-12 text-white">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/5 p-8 shadow-2xl backdrop-blur">
        <a href="/" className="mb-8 inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt">
          <img src="/favicon.svg" className="size-11" alt="" aria-hidden="true" />
          <span className="font-display text-3xl font-semibold tracking-tight">GrindLab</span>
        </a>
        {children}
      </div>
    </main>
  );
}
