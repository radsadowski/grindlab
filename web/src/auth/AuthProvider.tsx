import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { setBearerToken, setUnauthorizedHandler } from "@vcoach/shared";
import { createTokens, exchangeCode, logoutUrl, refreshIdentity, type AuthTokens } from "./cognito";
import { getCognitoConfig } from "./config";
import { consumeLoginTransaction, safeReturnTo, startLogin } from "./pkce";

export const REFRESH_TOKEN_KEY = "grindlab.auth.refresh";

type AuthStatus = "disabled" | "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  enabled: boolean;
  status: AuthStatus;
  error: string | null;
  login: (returnTo?: string) => Promise<void>;
  completeLogin: (code: string, state: string) => Promise<string>;
  logout: () => void;
};

const disabledContext: AuthContextValue = {
  enabled: false,
  status: "disabled",
  error: null,
  login: async () => {},
  completeLogin: async () => "/",
  logout: () => {},
};

const AuthContext = createContext<AuthContextValue>(disabledContext);

function storedRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const config = useMemo(getCognitoConfig, []);
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>(config ? "loading" : "disabled");
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const refreshTokenRef = useRef<string | null>(storedRefreshToken());
  const bootstrappedRef = useRef(false);

  const resetSession = useCallback(() => {
    refreshTokenRef.current = null;
    sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    setBearerToken(null);
    setTokens(null);
    setError(null);
    setStatus(config ? "unauthenticated" : "disabled");
    queryClient.clear();
  }, [config, queryClient]);

  const acceptTokens = useCallback((next: AuthTokens) => {
    refreshTokenRef.current = next.refreshToken;
    if (next.refreshToken) {
      sessionStorage.setItem(REFRESH_TOKEN_KEY, next.refreshToken);
    }
    setBearerToken(next.idToken);
    setTokens(next);
    setError(null);
    setStatus("authenticated");
  }, []);

  const refreshSession = useCallback(async () => {
    if (!config) return;
    const refreshToken = refreshTokenRef.current;
    if (!refreshToken) {
      resetSession();
      return;
    }
    try {
      const payload = await refreshIdentity(config, refreshToken);
      acceptTokens(createTokens(config, payload, refreshToken));
    } catch {
      resetSession();
    }
  }, [acceptTokens, config, resetSession]);

  useEffect(() => {
    if (!config || bootstrappedRef.current) return;
    bootstrappedRef.current = true;
    if (!refreshTokenRef.current) {
      setStatus("unauthenticated");
      return;
    }
    void refreshSession();
  }, [config, refreshSession]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      resetSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [resetSession]);

  useEffect(() => {
    if (!config || !tokens) return;
    const delay = Math.max(5_000, tokens.expiresAt - Date.now() - 60_000);
    const timer = window.setTimeout(() => void refreshSession(), delay);
    return () => window.clearTimeout(timer);
  }, [config, refreshSession, tokens]);

  const login = useCallback(
    async (returnTo = "/") => {
      if (!config) return;
      setError(null);
      try {
        window.location.assign(await startLogin(config, returnTo));
      } catch {
        setError("Sign-in could not be started. Please try again.");
      }
    },
    [config],
  );

  const completeLogin = useCallback(
    async (code: string, state: string) => {
      if (!config) throw new Error("Sign-in is not configured.");
      const transaction = consumeLoginTransaction();
      if (!transaction || transaction.state !== state) {
        throw new Error("This sign-in response is invalid or has expired.");
      }
      const payload = await exchangeCode(config, code, transaction.verifier);
      const next = createTokens(config, payload, null, transaction.nonce);
      queryClient.clear();
      acceptTokens(next);
      return safeReturnTo(transaction.returnTo);
    },
    [acceptTokens, config, queryClient],
  );

  const logout = useCallback(() => {
    if (!config) return;
    resetSession();
    window.location.assign(logoutUrl(config));
  }, [config, resetSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      enabled: !!config,
      status,
      error,
      login,
      completeLogin,
      logout,
    }),
    [completeLogin, config, error, login, logout, status],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
