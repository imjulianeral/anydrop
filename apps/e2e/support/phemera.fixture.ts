import { randomInt } from "node:crypto";

import { test as base } from "@e2e-dev/web";
import type { WebRoute } from "@e2e-dev/web";

import { createAccount, putAccountCookie } from "./accounts.ts";
import type { Account, Plan } from "./accounts.ts";
import { RemotePeer } from "./peer.ts";
import { backendUrl, backofficeUrl, webUrl } from "./stack.config.ts";

const OCTET_LIMIT = 254;

const randomNetwork = () =>
  `10.${randomInt(OCTET_LIMIT) + 1}.${randomInt(OCTET_LIMIT) + 1}.${randomInt(OCTET_LIMIT) + 1}`;

export const test = base.extend<{
  network: string;
  peer: RemotePeer;
  signIn: (plan?: Plan) => Promise<Account>;
}>({
  network: [
    async ({ browser }, provide) => {
      const network = randomNetwork();
      const tagNetwork = async (route: WebRoute) => {
        await route.continue({
          headers: { ...route.request.headers, "cf-connecting-ip": network },
        });
      };
      await browser.route(`${backendUrl}/**`, tagNetwork);
      await browser.route(`${webUrl}/auth/**`, tagNetwork);
      await browser.route(`${backofficeUrl}/auth/**`, tagNetwork);
      await provide(network);
    },
    { auto: true },
  ],
  signIn: async ({ browser, network }, provide) => {
    await provide(async (plan = "free") => {
      const account = await createAccount(network, plan);
      await putAccountCookie(browser, account);
      return account;
    });
  },
  peer: async ({ network }, provide) => {
    await provide(
      await RemotePeer.join(network, `Remote ${randomInt(100_000)}`)
    );
  },
});

export { describe } from "@e2e-dev/web";
