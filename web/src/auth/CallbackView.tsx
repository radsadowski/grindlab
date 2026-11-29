import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "./AuthProvider";

export function CallbackView() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const code = params.get("code");
  const state = params.get("state");
  const providerError = params.get("error");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (providerError) {
      setError("Sign-in was cancelled. You can try again.");
      return;
    }
    if (!code || !state) {
      setError("This sign-in link is incomplete.");
      return;
    }

    void auth
      .completeLogin(code, state)
      .then((returnTo) => navigate(returnTo, { replace: true }))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Sign-in could not be completed.");
      });
  }, [auth, code, navigate, providerError, state]);

  return (
    <main className="grid min-h-dvh place-items-center bg-pine px-5 py-12 text-white">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/5 p-8 text-center shadow-2xl">
        <img src="/favicon.svg" className="mx-auto size-12" alt="" aria-hidden="true" />
        {error ? (
          <>
            <h1 className="mt-5 font-display text-3xl font-semibold">Sign-in failed</h1>
            <p role="alert" className="mt-3 text-sm leading-6 text-red-300">
              {error}
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex h-11 items-center rounded-full bg-volt px-6 text-sm font-semibold text-pine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt"
            >
              Try again
            </Link>
          </>
        ) : (
          <>
            <h1 className="mt-5 font-display text-3xl font-semibold">Opening your journal</h1>
            <p role="status" className="mt-3 text-sm text-[#c2d2c8]">
              Confirming your secure session…
            </p>
          </>
        )}
      </div>
    </main>
  );
}
