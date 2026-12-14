import { startAuthentication } from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";

export interface AccountSession {
  user: { id: string; name: string; email: string | null } | null;
  rp_id: string;
  csrf_token: string;
}

export type PasskeyAuthenticator = "app" | "security_key";

export class AuthError extends Error {
  readonly code: string | null;

  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

const UNREACHABLE =
  "Couldn't reach Phemera. Check your connection and try again.";
const UNAVAILABLE =
  "Phemera is temporarily unavailable. Try again in a moment.";
const FAILED = "Something went wrong. Please try again.";

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export const AUTH_RETRY_DELAYS_MS = [300, 1000, 2500] as const;

const REPEATABLE_PATHS = new Set(["logout"]);

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  delays: readonly number[]
): Promise<Response | null> {
  const response = await fetch(url, init).catch(() => null);
  const transient =
    response === null || TRANSIENT_STATUSES.has(response.status);
  const [delay, ...rest] = delays;
  if (!transient || delay === undefined) {
    return response;
  }
  await wait(delay);
  return fetchWithRetry(url, init, rest);
}

export async function authRequest<T>(
  path: string,
  csrfToken?: string,
  body?: unknown
): Promise<T> {
  const method = csrfToken ? "POST" : "GET";
  const repeatable = method === "GET" || REPEATABLE_PATHS.has(path);
  const response = await fetchWithRetry(
    `/auth/${path}`,
    {
      method,
      credentials: "same-origin",
      headers: csrfToken
        ? { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }
        : {},
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    repeatable ? AUTH_RETRY_DELAYS_MS : []
  );
  if (response === null) {
    throw new AuthError(UNREACHABLE, "network");
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const fallback = TRANSIENT_STATUSES.has(response.status)
      ? UNAVAILABLE
      : FAILED;
    throw new AuthError(error?.error ?? fallback, error?.code ?? null);
  }
  return response.json();
}

export const isAccessLost = (error: unknown): boolean =>
  error instanceof AuthError &&
  (error.code === "unauthenticated" || error.code === "operator_required");

export const getAccountSession = () => authRequest<AccountSession>("session");

export async function signInWithPasskey(
  csrfToken: string,
  authenticator: PasskeyAuthenticator
): Promise<void> {
  const optionsJSON = await authRequest<PublicKeyCredentialRequestOptionsJSON>(
    "passkeys/authentication/options",
    csrfToken,
    { authenticator }
  );
  const credential = await startAuthentication({ optionsJSON });
  await authRequest("passkeys/authentication", csrfToken, credential);
}

export const signInWithEmail = (
  csrfToken: string,
  email: string,
  password: string
) => authRequest("email/signin", csrfToken, { email, password });

export const logout = (csrfToken: string) => authRequest("logout", csrfToken);
