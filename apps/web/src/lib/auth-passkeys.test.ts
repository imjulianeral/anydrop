/* oxlint-disable landmines-testing/no-test-doubles -- No authenticator exists outside a real browser, so the WebAuthn ceremony and Signal API are the replaced boundary; the network still goes through MSW. */
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signalAccount, signInWithPasskey, signUpWithPasskey } from "./auth.ts";
import type { AccountUser } from "./auth.ts";
import { interceptNetwork } from "./network.test-utils.ts";

vi.mock(import("@simplewebauthn/browser"), () => ({
  startAuthentication: vi.fn<typeof startAuthentication>(),
  startRegistration: vi.fn<typeof startRegistration>(),
}));

const network = interceptNetwork();
const sent: Request[] = [];

const answer = (path: string, respond: () => Response) => {
  network.use(
    http.post(
      `/auth/${path}`,
      ({ request }) => {
        sent.push(request.clone());
        return respond();
      },
      { once: true }
    )
  );
};

const sentBodies = () =>
  Promise.all(
    sent.map(async (request) => ({
      path: new URL(request.url).pathname,
      body: JSON.parse(await request.text()),
    }))
  );

describe("passkeys", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("sends the signed passkey response to the verification endpoint", async () => {
    const proof = { id: "credential", response: { signature: "signed" } };
    vi.mocked(startAuthentication).mockResolvedValue(
      proof as Awaited<ReturnType<typeof startAuthentication>>
    );
    answer("passkeys/authentication/options", () =>
      HttpResponse.json({ challenge: "challenge" })
    );
    answer("passkeys/authentication", () => HttpResponse.json({ ok: true }));
    await signInWithPasskey("csrf", "security_key", "phemera.test");
    expect(startAuthentication).toHaveBeenCalledWith({
      optionsJSON: { challenge: "challenge" },
    });
    await expect(sentBodies()).resolves.toStrictEqual([
      {
        path: "/auth/passkeys/authentication/options",
        body: { authenticator: "security_key" },
      },
      { path: "/auth/passkeys/authentication", body: proof },
    ]);
  });

  it("passkey sign-up sends the name and chosen authenticator", async () => {
    const credential = { id: "credential", response: {} };
    vi.mocked(startRegistration).mockResolvedValue(
      credential as Awaited<ReturnType<typeof startRegistration>>
    );
    answer("passkeys/signup/options", () =>
      HttpResponse.json({ challenge: "challenge" })
    );
    answer("passkeys/signup", () => HttpResponse.json({ ok: true }));
    await signUpWithPasskey("csrf", "Ada", "app");
    await expect(sentBodies()).resolves.toStrictEqual([
      {
        path: "/auth/passkeys/signup/options",
        body: { name: "Ada", authenticator: "app" },
      },
      { path: "/auth/passkeys/signup", body: credential },
    ]);
  });

  it("tells the password manager to forget passkeys this site no longer knows", async () => {
    const signalUnknownCredential = vi.fn<() => Promise<void>>(() =>
      Promise.resolve()
    );
    vi.stubGlobal("PublicKeyCredential", { signalUnknownCredential });
    vi.mocked(startAuthentication).mockResolvedValue({
      id: "stale",
    } as Awaited<ReturnType<typeof startAuthentication>>);
    answer("passkeys/authentication/options", () =>
      HttpResponse.json({ challenge: "challenge" })
    );
    answer("passkeys/authentication", () =>
      HttpResponse.json(
        { error: "Unknown", code: "unknown_credential" },
        { status: 422 }
      )
    );
    await expect(
      signInWithPasskey("csrf", "app", "phemera.test")
    ).rejects.toThrow("Unknown");
    expect(signalUnknownCredential).toHaveBeenCalledWith({
      rpId: "phemera.test",
      credentialId: "stale",
    });
  });

  it("signals the accepted passkeys and current name", async () => {
    const user: AccountUser = {
      id: "user",
      name: "Ada",
      email: null,
      webauthn_id: "dXNlcg",
      google: null,
      github: null,
      password: null,
      passkeys: [
        {
          id: "one",
          name: "iCloud Keychain",
          backed_up: true,
          transports: ["internal"],
          created_at: "2026-09-26T00:00:00Z",
          last_used_at: null,
        },
      ],
      reauth_until: "2026-09-26T00:10:00Z",
      plan: "free",
      effective_plan: "free",
      team: null,
    };
    const signalAllAcceptedCredentials = vi.fn<() => Promise<void>>(() =>
      Promise.resolve()
    );
    const signalCurrentUserDetails = vi.fn<() => Promise<void>>(() =>
      Promise.reject(new Error("Not allowed"))
    );
    vi.stubGlobal("PublicKeyCredential", {
      signalAllAcceptedCredentials,
      signalCurrentUserDetails,
    });
    await signalAccount("phemera.test", user);
    expect(signalAllAcceptedCredentials).toHaveBeenCalledWith({
      rpId: "phemera.test",
      userId: "dXNlcg",
      allAcceptedCredentialIds: ["one"],
    });
    expect(signalCurrentUserDetails).toHaveBeenCalledWith({
      rpId: "phemera.test",
      userId: "dXNlcg",
      name: "Ada",
      displayName: "Ada",
    });
  });
});
