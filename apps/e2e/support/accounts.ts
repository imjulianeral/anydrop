import type { WebApp, Browser, Cookie } from "@e2e-dev/web";
import type { Screen } from "e2e";

import { linkFromEmail, uniqueEmail } from "./mailbox.ts";
import { webUrl } from "./stack.config.ts";

export type Plan = "free" | "pro" | "team" | "multi_team";

export interface Account {
  name: string;
  email: string;
  password: string;
  cookie: string;
}

const ACCOUNT_COOKIE = "_phemera_account";

class AuthClient {
  readonly #network: string;
  #cookie = "";

  constructor(network: string) {
    this.#network = network;
  }

  get cookie(): string {
    return this.#cookie;
  }

  async csrf(): Promise<string> {
    const session = await this.#request<{ csrf_token: string }>(
      "GET",
      "session"
    );
    return session.csrf_token;
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    const csrf = await this.csrf();
    return await this.#request<T>("POST", path, body, csrf);
  }

  async #request<T>(
    method: string,
    path: string,
    body?: unknown,
    csrf?: string
  ): Promise<T> {
    const headers: Record<string, string> = {
      "cf-connecting-ip": this.#network,
      origin: webUrl,
    };
    if (this.#cookie) {
      headers.cookie = `${ACCOUNT_COOKIE}=${this.#cookie}`;
    }
    if (csrf) {
      headers["content-type"] = "application/json";
      headers["x-csrf-token"] = csrf;
    }
    const response = await fetch(`${webUrl}/auth/${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      method,
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const separator = pair.indexOf("=");
      if (pair.slice(0, separator) === ACCOUNT_COOKIE) {
        this.#cookie = pair.slice(separator + 1);
      }
    }
    if (!response.ok) {
      throw new Error(
        `${method} /auth/${path} failed (${response.status}): ${await response.text()}`
      );
    }
    return (await response.json()) as T;
  }
}

export const createAccount = async (
  network: string,
  plan: Plan = "free",
  label: string = plan
): Promise<Account> => {
  const client = new AuthClient(network);
  const account = {
    email: uniqueEmail(label),
    name: `${label[0]?.toUpperCase()}${label.slice(1)} Owner`,
    password: "fresh-account-password-1",
  };
  await client.post("email/signup", account);
  const link = await linkFromEmail(account.email, /^Confirm your email/u);
  await client.post("email/confirmation", { token: link.hash.slice(1) });
  if (plan !== "free") {
    await client.post("billing/checkout", { interval: "month", plan });
  }
  return { ...account, cookie: client.cookie };
};

export const putAccountCookie = async (
  browser: Browser,
  account: Account
): Promise<void> => {
  await browser.setCookies([
    {
      httpOnly: true,
      name: ACCOUNT_COOKIE,
      sameSite: "Lax",
      url: webUrl,
      value: account.cookie,
    },
  ]);
};

export const switchAccount = async (
  { app, browser, screen }: { app: WebApp; browser: Browser; screen: Screen },
  to: Account | Cookie[]
): Promise<void> => {
  await app.clearState();
  await screen.getByRole("button", "Sign in").waitFor();
  await (Array.isArray(to)
    ? browser.setCookies(to)
    : putAccountCookie(browser, to));
};
