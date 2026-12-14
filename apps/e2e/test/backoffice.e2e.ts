import type { Screen, Secret } from "e2e";
import { credentials, expect } from "e2e";

import { createAccount } from "../support/accounts.ts";
import { describe, test } from "../support/phemera.fixture.ts";
import { backofficeUrl } from "../support/stack.config.ts";

const backoffice = (path = "/") => `${backofficeUrl}${path}`;

const signInToBackoffice = async (
  screen: Screen,
  email: string,
  password: string | Secret
) => {
  await screen.getByRole("textbox", "Email").fill(email);
  await screen.getByLabel("Password").fill(password);
  await screen.getByRole("button", "Sign in with email").tap();
};

describe("backoffice", { tags: ["backoffice"] }, () => {
  describe("signing in", () => {
    test("sends a signed-out visitor to sign in", async ({
      app,
      browser,
      screen,
    }) => {
      await app.open(backoffice("/accounts"));

      await expect(browser).toHaveURL(backoffice("/sign-in"));
      await expect(screen.getByRole("heading", "Sign in")).toBeVisible();
    });

    test("signs an operator in", async ({ app, browser, screen }) => {
      const operator = credentials.user("operator");
      await app.open(backoffice("/sign-in"));

      await signInToBackoffice(screen, operator.username, operator.password);

      await expect(screen.getByRole("heading", "Overview")).toBeVisible();
      await expect(browser).toHaveURL(backoffice("/"));
    });

    test("refuses an account that is not an operator", async ({
      app,
      screen,
    }) => {
      const free = credentials.user("free");
      await app.open(backoffice("/sign-in"));

      await signInToBackoffice(screen, free.username, free.password);

      await expect(
        screen.getByRole("heading", "This account can’t open the backoffice")
      ).toBeVisible();
      await expect(screen.getByRole("main")).toContainText(
        "You’re signed in as Free Tester"
      );
    });

    test("rejects a wrong password", async ({ app, screen }) => {
      await app.open(backoffice("/sign-in"));

      await signInToBackoffice(
        screen,
        "operator@e2e.test",
        "not-the-password-1"
      );

      await expect(screen.getByRole("alert")).toBeVisible();
      await expect(screen.getByRole("heading", "Overview")).toBeHidden();
    });
  });

  describe("as an operator", () => {
    test.beforeEach(async ({ app, screen }) => {
      const operator = credentials.user("operator");
      await app.open(backoffice("/sign-in"));
      await signInToBackoffice(screen, operator.username, operator.password);
      await screen.getByRole("heading", "Overview").waitFor();
    });

    test("shows the overview for the last 30 days", async ({ screen }) => {
      await expect(screen.getByRole("tab", "30 days")).toHaveAttribute(
        "aria-selected",
        "true"
      );
      await expect(screen.getByRole("heading", "Plans")).toBeVisible();
      await expect(
        screen.getByRole("heading", "Latest sign-ups")
      ).toBeVisible();
    });

    test("switches the overview to the last 7 days", async ({ screen }) => {
      await screen.getByRole("tab", "7 days").tap();

      await expect(screen.getByRole("tab", "7 days")).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });

    test("opens the accounts of one plan from the overview", async ({
      browser,
      screen,
    }) => {
      await screen.getByRole("link", /^Pro /u).tap();

      await expect(browser).toHaveURL(/\/accounts\?plan=pro/u);
      await expect(screen.getByRole("tab", "Pro")).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });

    test("finds an account by email", async ({ network, screen }) => {
      const account = await createAccount(network, "pro", "searched");
      await screen
        .getByRole("navigation", "Sections")
        .getByRole("link", "Accounts")
        .tap();

      await screen
        .getByRole("searchbox", "Search accounts")
        .fill(account.email);

      const rows = screen
        .getByRole("table")
        .getByRole("rowgroup")
        .last()
        .getByRole("row");
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText(account.email);
    });

    test("keeps an account out of another plan's tab", async ({
      network,
      screen,
    }) => {
      const account = await createAccount(network, "pro", "filtered");
      await screen
        .getByRole("navigation", "Sections")
        .getByRole("link", "Accounts")
        .tap();
      await screen
        .getByRole("searchbox", "Search accounts")
        .fill(account.email);
      await screen.getByRole("table").getByText(account.email).waitFor();

      await screen.getByRole("tab", "Team").tap();

      await expect(
        screen.getByRole("table").getByText(account.email)
      ).toBeHidden();
    });

    test("signs the operator out", async ({ browser, screen }) => {
      await screen.getByRole("button", "Sign out").tap();

      await expect(screen.getByRole("heading", "Sign in")).toBeVisible();
      await expect(browser).toHaveURL(backoffice("/sign-in"));
    });
  });
});
