import type { CognitoConfig } from "./config";

type TokenResponse = {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
};

export type TokenClaims = {
  sub: string;
  aud: string | string[];
  exp: number;
  nonce?: string;
};

export type AuthTokens = {
  idToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

const EXPIRY_SKEW_MS = 60_000;

function decodeBase64Url(value: string): string {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return atob(padded);
}

export function readClaims(idToken: string): TokenClaims {
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts[1]) {
    throw new Error("The identity provider returned an invalid token.");
  }
  try {
    const claims = JSON.parse(decodeBase64Url(parts[1])) as Partial<TokenClaims>;
    if (
      typeof claims.sub !== "string" ||
      (typeof claims.aud !== "string" && !Array.isArray(claims.aud)) ||
      typeof claims.exp !== "number"
    ) {
      throw new Error("invalid claims");
    }
    return claims as TokenClaims;
  } catch {
    throw new Error("The identity provider returned an invalid token.");
  }
}

export function createTokens(
  config: CognitoConfig,
  payload: TokenResponse,
  previousRefreshToken: string | null = null,
  expectedNonce?: string,
): AuthTokens {
  if (!payload.id_token) {
    throw new Error("The identity provider did not return an ID token.");
  }
  const claims = readClaims(payload.id_token);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(config.clientId)) {
    throw new Error("The identity token belongs to another application.");
  }
  if (expectedNonce && claims.nonce !== expectedNonce) {
    throw new Error("The sign-in response did not match this request.");
  }
  const expiresAt = Math.max(claims.exp * 1000, Date.now() + 1_000);
  if (expiresAt <= Date.now() + EXPIRY_SKEW_MS) {
    throw new Error("The identity token has already expired.");
  }

  return {
    idToken: payload.id_token,
    refreshToken: payload.refresh_token ?? previousRefreshToken,
    expiresAt,
  };
}

export async function exchangeCode(
  config: CognitoConfig,
  code: string,
  verifier: string,
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    code,
    redirect_uri: config.redirectUri,
    code_verifier: verifier,
  });
  return requestTokensWithEndpoint(`${config.domain}/oauth2/token`, body);
}

export async function refreshIdentity(
  config: CognitoConfig,
  refreshToken: string,
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: config.clientId,
    refresh_token: refreshToken,
  });
  return requestTokensWithEndpoint(`${config.domain}/oauth2/token`, body);
}

async function requestTokensWithEndpoint(endpoint: string, body: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error("Sign-in could not be completed. Please try again.");
  }
  let payload: TokenResponse;
  try {
    payload = (await response.json()) as TokenResponse;
  } catch {
    throw new Error("The identity provider returned an invalid response.");
  }
  if (!payload.id_token && !payload.refresh_token) {
    throw new Error("The identity provider did not return a usable session.");
  }
  return payload;
}

export function logoutUrl(config: CognitoConfig): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    logout_uri: config.logoutUri,
  });
  return `${config.domain}/logout?${params.toString()}`;
}
