import { afterEach, describe, expect, it, vi } from "vitest";
import type { CognitoConfig } from "./config";
import { createTokens, exchangeCode, logoutUrl, readClaims } from "./cognito";

const config: CognitoConfig = {
  domain: "https://login.grindlab.pro",
  clientId: "client-123",
  redirectUri: "https://grindlab.pro/auth/callback",
  logoutUri: "https://grindlab.pro/login",
};

function token(claims: Record<string, unknown>): string {
  const encode = (value: Record<string, unknown>) =>
    btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}.signature`;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Cognito token handling", () => {
  it("accepts a correctly addressed unexpired ID token", () => {
    const idToken = token({
      sub: "athlete-1",
      aud: "client-123",
      exp: Math.floor(Date.now() / 1000) + 3600,
      nonce: "expected-nonce",
    });

    const tokens = createTokens(config, { id_token: idToken, refresh_token: "refresh-1" }, null, "expected-nonce");

    expect(readClaims(tokens.idToken).sub).toBe("athlete-1");
    expect(tokens.refreshToken).toBe("refresh-1");
    expect(tokens.expiresAt).toBeGreaterThan(Date.now());
  });

  it("rejects tokens for another app, a mismatched nonce or an expired session", () => {
    const claims = {
      sub: "athlete-1",
      aud: "client-123",
      exp: Math.floor(Date.now() / 1000) + 3600,
      nonce: "expected-nonce",
    };

    expect(() => createTokens(config, { id_token: token({ ...claims, aud: "other" }) }, null, "expected-nonce")).toThrow(
      "another application",
    );
    expect(() => createTokens(config, { id_token: token(claims) }, null, "wrong-nonce")).toThrow(
      "did not match",
    );
    expect(() =>
      createTokens(config, { id_token: token({ ...claims, exp: Math.floor(Date.now() / 1000) - 1 }) }, null),
    ).toThrow("expired");
  });

  it("exchanges a code with PKCE and no client secret", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id_token: "token", refresh_token: "refresh" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await exchangeCode(config, "authorization-code", "verifier-123");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = init.body as URLSearchParams;
    expect(url).toBe("https://login.grindlab.pro/oauth2/token");
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code_verifier")).toBe("verifier-123");
    expect(body.get("redirect_uri")).toBe("https://grindlab.pro/auth/callback");
    expect(body.get("client_secret")).toBeNull();
  });

  it("refreshes an existing session without a client secret", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id_token: "token" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { refreshIdentity } = await import("./cognito");
    await refreshIdentity(config, "refresh-1");

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = init.body as URLSearchParams;
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("refresh-1");
    expect(body.get("client_secret")).toBeNull();
  });

  it("builds a logout URL with the registered destination", () => {
    const url = new URL(logoutUrl(config));
    expect(url.pathname).toBe("/logout");
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("logout_uri")).toBe("https://grindlab.pro/login");
  });
});
