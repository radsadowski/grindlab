export type CognitoConfig = {
  domain: string;
  clientId: string;
  redirectUri: string;
  logoutUri: string;
};

export const CALLBACK_PATH = "/auth/callback";
export const LOGIN_PATH = "/login";

function normalizedDomain(raw: string): string {
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

export function getCognitoConfig(): CognitoConfig | null {
  const domain = import.meta.env.VITE_COGNITO_DOMAIN?.trim();
  const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID?.trim();
  if (!domain || !clientId) return null;

  const origin = window.location.origin;
  return {
    domain: normalizedDomain(domain),
    clientId,
    redirectUri: import.meta.env.VITE_COGNITO_REDIRECT_URI?.trim() || `${origin}${CALLBACK_PATH}`,
    logoutUri: import.meta.env.VITE_COGNITO_LOGOUT_URI?.trim() || `${origin}${LOGIN_PATH}`,
  };
}
