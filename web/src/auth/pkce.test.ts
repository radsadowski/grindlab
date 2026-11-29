import { afterEach, describe, expect, it } from "vitest";
import type { CognitoConfig } from "./config";
import { codeChallenge, consumeLoginTransaction, randomValue, safeReturnTo, startLogin } from "./pkce";

const config: CognitoConfig = {
  domain: "https://login.grindlab.pro",
  clientId: "client-123",
  redirectUri: "https://grindlab.pro/auth/callback",
  logoutUri: "https://grindlab.pro/login",
};

afterEach(() => {
  sessionStorage.clear();
});

describe("PKCE login", () => {
  it("matches the RFC 7636 challenge example", async () => {
    await expect(
      codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
    ).resolves.toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("generates unpredictable URL-safe values", () => {
    const first = randomValue();
    const second = randomValue();
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("stores a one-time transaction and builds the Cognito authorization URL", async () => {
    const url = new URL(await startLogin(config, "/goals"));

    expect(url.origin).toBe("https://login.grindlab.pro");
    expect(url.pathname).toBe("/oauth2/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toBe("openid email profile");

    const transaction = consumeLoginTransaction();
    expect(transaction?.returnTo).toBe("/goals");
    expect(transaction?.state).toBe(url.searchParams.get("state"));
    expect(transaction?.nonce).toBe(url.searchParams.get("nonce"));
    expect(consumeLoginTransaction()).toBeNull();
  });

  it("rejects unsafe return destinations and stale transactions", () => {
    expect(safeReturnTo("https://attacker.example")).toBe("/");
    expect(safeReturnTo("//attacker.example")).toBe("/");
    expect(safeReturnTo("/plan?week=2")).toBe("/plan?week=2");

    sessionStorage.setItem(
      "grindlab.auth.transaction",
      JSON.stringify({
        verifier: "v",
        state: "s",
        nonce: "n",
        returnTo: "/",
        createdAt: Date.now() - 11 * 60 * 1000,
      }),
    );
    expect(consumeLoginTransaction()).toBeNull();
  });
});
