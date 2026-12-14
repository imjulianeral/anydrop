import { credentials, expect } from "e2e";

import { DEVICE_KEYS, signInWithEmail } from "../support/auth.ts";
import { test } from "../support/phemera.fixture.ts";
import { sessionAccounts } from "../support/stack.config.ts";

for (const name of sessionAccounts) {
  test.setup(
    `signs in as the ${name} account`,
    { sessions: [name] },
    async ({ app, browser, screen, session }) => {
      const user = credentials.user(name);
      await app.open("/");

      await signInWithEmail(screen, user.username, user.password);

      await expect(screen.getByRole("dialog")).toContainText(user.username);
      await browser.evaluate((keys) => {
        for (const key of keys) {
          localStorage.removeItem(key);
        }
        return null;
      }, DEVICE_KEYS);
      await session.save(name);
    }
  );
}
