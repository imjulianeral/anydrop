import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";

import { bestEffortAsync } from "./best-effort.ts";

export interface AccountPasskey {
  id: string;
  name: string;
  backed_up: boolean;
  transports: string[];
  created_at: string;
  last_used_at: string | null;
}

export type PlanId = "free" | "pro" | "team" | "multi_team" | "enterprise";

export interface ConnectedAccount {
  email: string | null;
  picture: string | null;
}

export interface AccountUser {
  id: string;
  name: string;
  email: string | null;
  webauthn_id: string;
  google: ConnectedAccount | null;
  github: ConnectedAccount | null;
  password: { email: string; confirmed: boolean } | null;
  passkeys: AccountPasskey[];
  reauth_until: string;
  plan: PlanId;
  effective_plan: PlanId;
  team: { id: string; name: string; role: "owner" | "member" } | null;
}

export interface AccountSession {
  user: AccountUser | null;
  rp_id: string;
  csrf_token: string;
  google_enabled: boolean;
  github_enabled: boolean;
  error: string | null;
  error_code: string | null;
  notice: string | null;
}

export type PasskeyAuthenticator = "app" | "security_key";

export type OAuthProvider = "google" | "github";

export type OAuthIntent = "sign_in" | "sign_up" | "link" | "reauth";

export const OAUTH_PROVIDERS: readonly OAuthProvider[] = ["google", "github"];

export const OAUTH_LABELS: Record<OAuthProvider, string> = {
  github: "GitHub",
  google: "Google",
};

export const enabledProviders = (session: AccountSession | null) =>
  OAUTH_PROVIDERS.filter(
    (provider) => session?.[`${provider}_enabled` as const]
  );

export const linkedProviders = (user: AccountUser) =>
  OAUTH_PROVIDERS.filter((provider) => user[provider]);

export const accountPicture = (user: AccountUser) =>
  user.google?.picture ?? user.github?.picture ?? null;

export class AuthError extends Error {
  readonly code: string | null;
  readonly credentialId: string | null;

  constructor(
    message: string,
    code: string | null = null,
    credentialId: string | null = null
  ) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.credentialId = credentialId;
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
  body?: unknown,
  method = "POST",
  headers: Record<string, string> = {}
): Promise<T> {
  const effectiveMethod = csrfToken ? method : "GET";
  const repeatable = effectiveMethod === "GET" || REPEATABLE_PATHS.has(path);
  const response = await fetchWithRetry(
    `/auth/${path}`,
    {
      method: effectiveMethod,
      credentials: "same-origin",
      headers: csrfToken
        ? {
            ...headers,
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          }
        : headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    repeatable ? AUTH_RETRY_DELAYS_MS : []
  );
  return readAuthResponse<T>(response);
}

export async function authUpload<T>(
  path: string,
  csrfToken: string,
  file: Blob
): Promise<T> {
  const response = await fetchWithRetry(
    `/auth/${path}`,
    {
      method: "PUT",
      credentials: "same-origin",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-CSRF-Token": csrfToken,
      },
      body: file,
    },
    AUTH_RETRY_DELAYS_MS
  );
  return readAuthResponse<T>(response);
}

async function readAuthResponse<T>(response: Response | null): Promise<T> {
  if (response === null) {
    throw new AuthError(UNREACHABLE, "network");
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const fallback = TRANSIENT_STATUSES.has(response.status)
      ? UNAVAILABLE
      : FAILED;
    throw new AuthError(
      error?.error ?? fallback,
      error?.code ?? null,
      error?.credential_id ?? null
    );
  }
  return response.json();
}

export const isReauthRequired = (error: unknown): boolean =>
  error instanceof AuthError && error.code === "reauth_required";

export const isAccountNotFound = (error: unknown): boolean =>
  error instanceof AuthError && error.code === "unknown_credential";

export const getAccountSession = () => authRequest<AccountSession>("session");

export async function startOAuth(
  csrfToken: string,
  provider: OAuthProvider,
  intent: OAuthIntent = "sign_in",
  returnTo?: string
): Promise<void> {
  const { url } = await authRequest<{ url: string }>(provider, csrfToken, {
    intent,
    return_to: returnTo,
  });
  globalThis.location.assign(url);
}

export async function signUpWithPasskey(
  csrfToken: string,
  name: string,
  authenticator: PasskeyAuthenticator
): Promise<void> {
  const optionsJSON = await authRequest<PublicKeyCredentialCreationOptionsJSON>(
    "passkeys/signup/options",
    csrfToken,
    { name, authenticator }
  );
  const credential = await startRegistration({ optionsJSON });
  await authRequest("passkeys/signup", csrfToken, credential);
}

export async function signInWithPasskey(
  csrfToken: string,
  authenticator: PasskeyAuthenticator,
  rpId: string
): Promise<void> {
  const optionsJSON = await authRequest<PublicKeyCredentialRequestOptionsJSON>(
    "passkeys/authentication/options",
    csrfToken,
    { authenticator }
  );
  const credential = await startAuthentication({ optionsJSON });
  try {
    await authRequest("passkeys/authentication", csrfToken, credential);
  } catch (error) {
    if (error instanceof AuthError && error.code === "unknown_credential") {
      await signalUnknownCredential(rpId, credential.id);
    }
    throw error;
  }
}

export async function reauthenticateWithPasskey(
  csrfToken: string
): Promise<void> {
  const optionsJSON = await authRequest<PublicKeyCredentialRequestOptionsJSON>(
    "passkeys/reauthentication/options",
    csrfToken
  );
  const credential = await startAuthentication({ optionsJSON });
  await authRequest("passkeys/reauthentication", csrfToken, credential);
}

export async function addPasskey(
  csrfToken: string,
  authenticator: PasskeyAuthenticator
): Promise<void> {
  const optionsJSON = await authRequest<PublicKeyCredentialCreationOptionsJSON>(
    "passkeys/registration/options",
    csrfToken,
    { authenticator }
  );
  const credential = await startRegistration({ optionsJSON });
  await authRequest("passkeys/registration", csrfToken, credential);
}

export const signUpWithEmail = (
  csrfToken: string,
  account: { name: string; email: string; password: string }
) => authRequest("email/signup", csrfToken, account);

export async function signInWithEmail(
  csrfToken: string,
  email: string,
  password: string
): Promise<"signed_in" | "unconfirmed"> {
  try {
    await authRequest("email/signin", csrfToken, { email, password });
    return "signed_in";
  } catch (error) {
    if (error instanceof AuthError && error.code === "email_unconfirmed") {
      return "unconfirmed";
    }
    throw error;
  }
}

export const resendConfirmation = (csrfToken: string, email: string) =>
  authRequest("email/confirmation/resend", csrfToken, { email });

export const confirmEmail = (
  csrfToken: string,
  token: string,
  password?: string
) =>
  authRequest<{ signed_in: boolean }>("email/confirmation", csrfToken, {
    token,
    ...(password === undefined ? {} : { password }),
  });

export const isPasswordRequired = (error: unknown): boolean =>
  error instanceof AuthError && error.code === "password_required";

export const requestPasswordReset = (csrfToken: string, email: string) =>
  authRequest("password/reset/request", csrfToken, { email });

export const resetPassword = (
  csrfToken: string,
  token: string,
  password: string
) => authRequest("password/reset", csrfToken, { token, password });

export const verifyPassword = (csrfToken: string, password: string) =>
  authRequest("password/verify", csrfToken, { password });

export const setPassword = (
  csrfToken: string,
  change: { password: string; email?: string }
) =>
  authRequest<{ status: "updated" | "confirmation_sent" }>(
    "password",
    csrfToken,
    change,
    "PUT"
  );

export const removePassword = (csrfToken: string) =>
  authRequest("password", csrfToken, undefined, "DELETE");

export const renamePasskey = (csrfToken: string, id: string, name: string) =>
  authRequest(
    `passkeys/${encodeURIComponent(id)}`,
    csrfToken,
    { name },
    "PATCH"
  );

export const removePasskey = (csrfToken: string, id: string) =>
  authRequest(
    `passkeys/${encodeURIComponent(id)}`,
    csrfToken,
    undefined,
    "DELETE"
  );

export const unlinkOAuth = (csrfToken: string, provider: OAuthProvider) =>
  authRequest(provider, csrfToken, undefined, "DELETE");

export const updateProfile = (csrfToken: string, name: string) =>
  authRequest("profile", csrfToken, { name }, "PATCH");

export const deleteAccount = (csrfToken: string) =>
  authRequest("account", csrfToken, undefined, "DELETE");

export const logout = (csrfToken: string) => authRequest("logout", csrfToken);

interface SignalApi {
  signalUnknownCredential?: (options: {
    rpId: string;
    credentialId: string;
  }) => Promise<void>;
  signalAllAcceptedCredentials?: (options: {
    rpId: string;
    userId: string;
    allAcceptedCredentialIds: string[];
  }) => Promise<void>;
  signalCurrentUserDetails?: (options: {
    rpId: string;
    userId: string;
    name: string;
    displayName: string;
  }) => Promise<void>;
}

const signalApi = (): SignalApi | null =>
  typeof PublicKeyCredential === "undefined"
    ? null
    : (PublicKeyCredential as unknown as SignalApi);

async function signal(send: (api: SignalApi) => Promise<void> | undefined) {
  const api = signalApi();
  if (!api) {
    return;
  }
  await bestEffortAsync(() => send(api));
}

export const signalUnknownCredential = (rpId: string, credentialId: string) =>
  signal((api) => api.signalUnknownCredential?.({ rpId, credentialId }));

export const signalAccount = (rpId: string, user: AccountUser) =>
  Promise.all([
    signal((api) =>
      api.signalAllAcceptedCredentials?.({
        rpId,
        userId: user.webauthn_id,
        allAcceptedCredentialIds: user.passkeys.map((passkey) => passkey.id),
      })
    ),
    signal((api) =>
      api.signalCurrentUserDetails?.({
        rpId,
        userId: user.webauthn_id,
        name: user.email ?? user.name,
        displayName: user.name,
      })
    ),
  ]);
