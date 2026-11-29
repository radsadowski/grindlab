import type { CognitoConfig } from "./config";

const TRANSACTION_KEY = "grindlab.auth.transaction";
const TRANSACTION_TTL_MS = 10 * 60 * 1000;

export type LoginTransaction = {
  verifier: string;
  state: string;
  nonce: string;
  returnTo: string;
  createdAt: number;
};

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function randomValue(bytes = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export async function startLogin(config: CognitoConfig, returnTo: string): Promise<string> {
  const verifier = randomValue(48);
  const state = randomValue();
  const nonce = randomValue();
  const transaction: LoginTransaction = {
    verifier,
    state,
    nonce,
    returnTo: safeReturnTo(returnTo),
    createdAt: Date.now(),
  };
  sessionStorage.setItem(TRANSACTION_KEY, JSON.stringify(transaction));

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: "S256",
  });
  return `${config.domain}/oauth2/authorize?${params.toString()}`;
}

export function consumeLoginTransaction(): LoginTransaction | null {
  const raw = sessionStorage.getItem(TRANSACTION_KEY);
  sessionStorage.removeItem(TRANSACTION_KEY);
  if (!raw) return null;

  try {
    const transaction = JSON.parse(raw) as LoginTransaction;
    if (
      typeof transaction.verifier !== "string" ||
      typeof transaction.state !== "string" ||
      typeof transaction.nonce !== "string" ||
      typeof transaction.returnTo !== "string" ||
      typeof transaction.createdAt !== "number" ||
      Date.now() - transaction.createdAt > TRANSACTION_TTL_MS
    ) {
      return null;
    }
    return transaction;
  } catch {
    return null;
  }
}
