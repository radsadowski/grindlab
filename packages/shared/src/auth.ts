let bearerToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** Sets the ID token used by every API and streaming request. */
export function setBearerToken(token: string | null): void {
  bearerToken = token;
}

/** Registers the app-level response to an expired or rejected session. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function authorizedHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init);
  if (bearerToken) {
    headers.set("authorization", `Bearer ${bearerToken}`);
  }
  return headers;
}

export function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}
