import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addPasskey,
  AUTH_RETRY_DELAYS_MS,
  AuthError,
  authRequest,
  confirmEmail,
  isPasswordRequired,
  isReauthRequired,
  setPassword,
  signalAccount,
  signInWithEmail,
  signUpWithEmail,
} from "./auth.ts";
import type { AccountUser } from "./auth.ts";
import { interceptNetwork } from "./network.test-utils.ts";

const network = interceptNetwork();
const sent: Request[] = [];

const answer = (
  method: "delete" | "get" | "post" | "put",
  path: string,
  ...responses: (() => Response)[]
) => {
  network.use(
    ...responses.map((respond) =>
      http[method](
        `/auth/${path}`,
        ({ request }) => {
          sent.push(request.clone());
          return respond();
        },
        { once: true }
      )
    )
  );
};

const sentBodies = () =>
  Promise.all(sent.map(async (request) => JSON.parse(await request.text())));

const signIn = () =>
  signInWithEmail("csrf", "ada@example.com", "correct horse battery");

const user: AccountUser = {
  id: "user",
  name: "Ada",
  email: null,
  webauthn_id: "dXNlcg",
  google: null,
  github: null,
  password: null,
  passkeys: [],
  reauth_until: "2026-09-26T00:10:00Z",
  plan: "free",
  effective_plan: "free",
  team: null,
};

describe("authentication", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("auth uses the website origin, cookies, and CSRF protection", async () => {
    answer("post", "logout", () => HttpResponse.json({ ok: true }));
    await authRequest("logout", "csrf");
    const [request] = sent;

    expect(new URL(request?.url ?? "").origin).toBe(location.origin);
    expect(request?.credentials).toBe("same-origin");
    expect(request?.headers.get("Content-Type")).toBe("application/json");
    expect(request?.headers.get("X-CSRF-Token")).toBe("csrf");
  });

  it("an unsupported browser never submits a passkey credential", async () => {
    answer("post", "passkeys/registration/options", () =>
      HttpResponse.json({ challenge: "challenge" })
    );

    await expect(addPasskey("csrf", "app")).rejects.toThrow(
      "WebAuthn is not supported"
    );
    expect(sent.map((request) => new URL(request.url).pathname)).toStrictEqual([
      "/auth/passkeys/registration/options",
    ]);
  });

  it("email sign-up and password changes send what the form collected", async () => {
    answer("post", "email/signup", () => HttpResponse.json({ ok: true }));
    answer("put", "password", () =>
      HttpResponse.json({ ok: true, status: "updated" })
    );
    const account = {
      email: "ada@example.com",
      name: "Ada",
      password: "correct horse battery",
    };
    await signUpWithEmail("csrf", account);

    await expect(
      setPassword("csrf", { password: "a brand new password" })
    ).resolves.toMatchObject({ status: "updated" });
    await expect(sentBodies()).resolves.toStrictEqual([
      account,
      { password: "a brand new password" },
    ]);
  });

  it("email sign-in tells an unconfirmed address apart from a wrong password, without retrying it", async () => {
    answer(
      "post",
      "email/signin",
      () => HttpResponse.json({ ok: true }),
      () =>
        HttpResponse.json(
          { code: "email_unconfirmed", error: "Confirm your email first." },
          { status: 403 }
        ),
      () =>
        HttpResponse.json(
          { code: "invalid_credentials", error: "Wrong email or password." },
          { status: 401 }
        )
    );

    await expect(signIn()).resolves.toBe("signed_in");
    await expect(signIn()).resolves.toBe("unconfirmed");
    await expect(signIn()).rejects.toThrow("Wrong email or password.");
    expect(sent).toHaveLength(3);
  });

  it("confirming from another browser asks for, then sends, the sign-up's password", async () => {
    answer(
      "post",
      "email/confirmation",
      () =>
        HttpResponse.json(
          { code: "password_required", error: "Enter the password." },
          { status: 403 }
        ),
      () => HttpResponse.json({ ok: true, signed_in: false })
    );

    const refused = await confirmEmail("csrf", "token").catch(
      (error: unknown) => error
    );

    expect(isPasswordRequired(refused)).toBeTruthy();
    await expect(
      confirmEmail("csrf", "token", "correct horse battery")
    ).resolves.toStrictEqual({ ok: true, signed_in: false });
    await expect(sentBodies()).resolves.toStrictEqual([
      { token: "token" },
      { token: "token", password: "correct horse battery" },
    ]);
  });

  it("exposes error codes so sensitive changes can step up", async () => {
    answer("delete", "account", () =>
      HttpResponse.json(
        { error: "Confirm it's you", code: "reauth_required" },
        { status: 403 }
      )
    );
    const failure = await authRequest("account", "csrf", undefined, "DELETE")
      .then(() => null)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AuthError);
    expect(isReauthRequired(failure)).toBeTruthy();
    expect(isReauthRequired(new Error("other"))).toBeFalsy();
  });

  it("ignores passkey signals in browsers without the Signal API", async () => {
    expect(globalThis.PublicKeyCredential).toBeUndefined();
    await expect(signalAccount("phemera.test", user)).resolves.toBeDefined();
  });

  it("surfaces backend errors and never replays a passkey step during an outage", async () => {
    answer("post", "logout", () =>
      HttpResponse.json({ error: "Sign in again" }, { status: 403 })
    );
    answer(
      "post",
      "passkeys/authentication",
      () => new HttpResponse("Unavailable", { status: 503 })
    );

    await expect(authRequest("logout", "csrf")).rejects.toThrow(
      "Sign in again"
    );
    await expect(
      authRequest("passkeys/authentication", "csrf", {})
    ).rejects.toThrow("temporarily unavailable");
    expect(sent).toHaveLength(2);
  });

  it("retries sign-out and reads while the backend restarts", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    answer(
      "post",
      "logout",
      () => HttpResponse.error(),
      () => new HttpResponse("Unavailable", { status: 503 }),
      () => HttpResponse.json({ ok: true })
    );
    const signedOut = authRequest("logout", "csrf");
    await vi.runAllTimersAsync();

    await expect(signedOut).resolves.toStrictEqual({ ok: true });
    expect(sent).toHaveLength(3);

    sent.length = 0;
    answer(
      "get",
      "session",
      ...Array.from(
        { length: AUTH_RETRY_DELAYS_MS.length + 1 },
        () => () => HttpResponse.error()
      )
    );
    await Promise.all([
      expect(authRequest("session")).rejects.toThrow("Couldn't reach Phemera"),
      vi.runAllTimersAsync(),
    ]);

    expect(sent).toHaveLength(AUTH_RETRY_DELAYS_MS.length + 1);

    vi.useRealTimers();
  });
});
