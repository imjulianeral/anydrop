import { credentials, expect } from "e2e";

import {
  accountDialog,
  fillSignUp,
  openEmailSignIn,
  signInWithEmail,
  signOut,
  signUpAndConfirm,
} from "../support/auth.ts";
import { linkFromEmail, uniqueEmail } from "../support/mailbox.ts";
import { describe, test } from "../support/phemera.fixture.ts";

const newAccount = (label: string) => ({
  email: uniqueEmail(label),
  name: "Grace Hopper",
  password: "first-password-12345",
});

describe("account", { tags: ["account"] }, () => {
  describe("signing in", () => {
    test("signs in with an email and password", async ({ app, screen }) => {
      const free = credentials.user("free");
      await app.open("/");

      await signInWithEmail(screen, free.username, free.password);

      const profile = accountDialog(screen);
      await expect(profile).toContainText("Free Tester");
      await expect(profile).toContainText(free.username);
    });

    test("rejects a wrong password", async ({ app, screen }) => {
      await app.open("/");
      await openEmailSignIn(screen);
      await screen.getByRole("textbox", "Email").fill("free@e2e.test");
      await screen.getByLabel("Password").fill("not-the-password-123");

      await screen.getByRole("dialog").getByRole("button", "Sign in").tap();

      await expect(screen.getByRole("alert")).toHaveText(
        "Wrong email or password."
      );
    });

    test("keeps sign in disabled until both fields are filled", async ({
      app,
      screen,
    }) => {
      await app.open("/");
      await openEmailSignIn(screen);

      await screen.getByRole("textbox", "Email").fill("free@e2e.test");

      await expect(
        screen.getByRole("dialog").getByRole("button", "Sign in")
      ).toBeDisabled();
    });

    test("closes the sign-in dialog to continue as a guest", async ({
      app,
      screen,
    }) => {
      await app.open("/");
      await screen.getByRole("button", "Sign in").tap();

      await screen.getByRole("button", "Continue as a guest").tap();

      await expect(screen.getByRole("dialog")).toBeHidden();
      await expect(screen.getByRole("button", "Sign in")).toBeVisible();
    });

    test("signs out", async ({ app, screen, signIn }) => {
      await signIn("free");
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();

      await screen.getByRole("button", "Sign out").tap();

      await expect(
        screen.getByRole("status").filter({ hasText: "Signed out." })
      ).toBeVisible();
      await expect(screen.getByRole("button", "Sign in")).toBeVisible();
    });
  });

  describe("creating an account", () => {
    test("asks to confirm the address after signing up", async ({
      app,
      screen,
    }) => {
      const account = newAccount("signup");
      await app.open("/");
      await fillSignUp(screen, account);

      await screen.getByRole("button", "Create account").tap();

      await expect(
        screen.getByRole("heading", "Check your inbox")
      ).toBeVisible();
      await expect(accountDialog(screen)).toContainText(
        `We sent a link to ${account.email}.`
      );
    });

    test("confirms the address from the emailed link", async ({
      app,
      screen,
    }) => {
      const account = newAccount("confirm");
      await app.open("/");
      await fillSignUp(screen, account);
      await screen.getByRole("button", "Create account").tap();
      await screen.getByRole("heading", "Check your inbox").waitFor();
      const link = await linkFromEmail(account.email, /^Confirm your email/u);
      await app.open(`${link.pathname}${link.hash}`);

      await screen.getByRole("button", "Confirm email").tap();

      await expect(
        screen.getByRole("heading", "Email confirmed")
      ).toBeVisible();
      await expect(screen.getByRole("main")).toContainText("You’re signed in.");
    });

    test("signs in with a newly confirmed account", async ({ app, screen }) => {
      const account = newAccount("fresh");
      await signUpAndConfirm(app, screen, account);

      await app.open("/");
      await screen.getByRole("button", "Your account").tap();

      await expect(accountDialog(screen)).toContainText(account.name);
    });

    test("refuses an incomplete confirmation link", async ({ app, screen }) => {
      await app.open("/confirm-email");

      await expect(screen.getByRole("button", "Confirm email")).toBeDisabled();
      await expect(screen.getByRole("main")).toContainText(
        "This link is incomplete. Open it again from the email."
      );
    });
  });

  describe("recovering a password", () => {
    test("emails a reset link from the sign-in form", async ({
      app,
      screen,
    }) => {
      const account = newAccount("forgot");
      await signUpAndConfirm(app, screen, account);
      await screen.getByRole("link", "Open Phemera").tap();
      await signOut(screen);
      await openEmailSignIn(screen);
      await screen.getByRole("button", "Forgot password?").tap();
      await screen.getByRole("textbox", "Email").fill(account.email);

      await screen.getByRole("button", "Email me a reset link").tap();

      await expect(accountDialog(screen)).toContainText(
        `If ${account.email} has an account, we sent it a link`
      );
    });

    test("sets a new password from the emailed link", async ({
      app,
      screen,
    }) => {
      const account = newAccount("reset");
      await signUpAndConfirm(app, screen, account);
      await screen.getByRole("link", "Open Phemera").tap();
      await signOut(screen);
      await openEmailSignIn(screen);
      await screen.getByRole("button", "Forgot password?").tap();
      await screen.getByRole("textbox", "Email").fill(account.email);
      await screen.getByRole("button", "Email me a reset link").tap();
      const link = await linkFromEmail(account.email, /^Reset your/u);
      await app.open(`${link.pathname}${link.hash}`);

      await screen.getByLabel("New password").fill("second-password-67890");
      await screen.getByRole("button", "Save password").tap();

      await expect(
        screen.getByRole("heading", "Password changed")
      ).toBeVisible();
    });

    test("signs in with the password chosen from a reset link", async ({
      app,
      screen,
    }) => {
      const account = newAccount("reset-signin");
      await signUpAndConfirm(app, screen, account);
      await screen.getByRole("link", "Open Phemera").tap();
      await signOut(screen);
      await openEmailSignIn(screen);
      await screen.getByRole("button", "Forgot password?").tap();
      await screen.getByRole("textbox", "Email").fill(account.email);
      await screen.getByRole("button", "Email me a reset link").tap();
      const link = await linkFromEmail(account.email, /^Reset your/u);
      await app.open(`${link.pathname}${link.hash}`);
      await screen.getByLabel("New password").fill("second-password-67890");
      await screen.getByRole("button", "Save password").tap();
      await screen.getByRole("link", "Open Phemera").tap();
      await signOut(screen);

      await signInWithEmail(screen, account.email, "second-password-67890");

      await expect(accountDialog(screen)).toContainText(account.email);
    });
  });

  describe("profile", () => {
    test("renames the account", async ({ app, screen }) => {
      await signUpAndConfirm(app, screen, newAccount("rename"));
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", "Edit your name").tap();

      await screen.getByRole("textbox", "your name").fill("Ada King");
      await screen.getByRole("button", "Save your name").tap();

      await expect(accountDialog(screen)).toContainText("Ada King");
    });

    test("changes the password", async ({ app, screen }) => {
      const account = newAccount("change");
      await signUpAndConfirm(app, screen, account);
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", /^Sign-in & security/u).tap();
      await screen.getByRole("button", "Change").tap();

      await screen.getByLabel("New password").fill("changed-password-24680");
      await screen.getByRole("button", "Save password").tap();

      await expect(screen.getByRole("button", "Change")).toBeVisible();
      await expect(accountDialog(screen)).toContainText(
        "Signs in with a password"
      );
    });

    test("deletes the account", async ({ app, screen }) => {
      const account = newAccount("delete");
      await signUpAndConfirm(app, screen, account);
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", /^Sign-in & security/u).tap();
      await screen.getByRole("button", "Delete account").tap();

      await screen.getByRole("button", "Delete account").tap();

      await expect(
        screen
          .getByRole("status")
          .filter({ hasText: "Your account was deleted." })
      ).toBeVisible();
    });

    test("cannot sign in to a deleted account", async ({ app, screen }) => {
      const account = newAccount("deleted");
      await signUpAndConfirm(app, screen, account);
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", /^Sign-in & security/u).tap();
      await screen.getByRole("button", "Delete account").tap();
      await screen.getByRole("button", "Delete account").tap();
      await screen
        .getByRole("status")
        .filter({ hasText: "Your account was deleted." })
        .waitFor();
      await openEmailSignIn(screen);
      await screen.getByRole("textbox", "Email").fill(account.email);
      await screen.getByLabel("Password").fill(account.password);

      await screen.getByRole("dialog").getByRole("button", "Sign in").tap();

      await expect(screen.getByRole("alert")).toHaveText(
        "Wrong email or password."
      );
    });
  });

  describe("sign-in methods", () => {
    test("explains that Google and GitHub are unavailable", async ({
      app,
      screen,
    }) => {
      await app.open("/");

      await screen.getByRole("button", "Sign in").tap();

      await expect(accountDialog(screen)).toContainText(
        "Google and GitHub sign-in are currently unavailable."
      );
    });

    test(
      "keeps the only sign-in method from being removed",
      {
        session: "free",
      },
      async ({ app, screen }) => {
        await app.open("/");
        await screen.getByRole("button", "Your account").tap();

        await screen.getByRole("button", /^Sign-in & security/u).tap();

        await expect(
          screen.getByRole("button", "Remove password")
        ).toBeDisabled();
      }
    );
  });

  describe("plan and billing", () => {
    test(
      "shows the current plan and its limits",
      {
        session: "team",
      },
      async ({ app, screen }) => {
        await app.open("/");
        await screen.getByRole("button", "Your account").tap();

        await screen.getByRole("button", /^Plan & billing/u).tap();

        const plan = screen.getByRole("region", "Current plan");
        await expect(plan).toContainText("Team");
        await expect(plan).toContainText("0 KB of 1 TB in live transfers");
      }
    );

    test("upgrades to Pro in local billing mode", async ({ app, screen }) => {
      await signUpAndConfirm(app, screen, newAccount("upgrade"));
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", /^Plan & billing/u).tap();

      await screen.getByRole("button", "Choose Pro").tap();

      await expect(screen.getByRole("region", "Current plan")).toContainText(
        "0 KB of 100 GB in live transfers"
      );
      await expect(
        screen.getByRole("listitem").filter({ hasText: "One person" })
      ).toContainText("This is your plan.");
    });

    test("moves to the free plan when a paid plan is cancelled", async ({
      app,
      screen,
    }) => {
      await signUpAndConfirm(app, screen, newAccount("cancel"));
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", /^Plan & billing/u).tap();
      await screen.getByRole("button", "Choose Pro").tap();
      await screen.getByRole("button", "Cancel plan").tap();

      await screen
        .getByRole("region", "Cancel plan")
        .getByRole("button", "Cancel plan")
        .tap();

      await expect(screen.getByRole("region", "Current plan")).toContainText(
        "Free has no storage quota."
      );
    });

    test("offers the cancelled plan again after cancelling", async ({
      app,
      screen,
    }) => {
      await signUpAndConfirm(app, screen, newAccount("rechoose"));
      await app.open("/");
      await screen.getByRole("button", "Your account").tap();
      await screen.getByRole("button", /^Plan & billing/u).tap();
      await screen.getByRole("button", "Choose Pro").tap();
      await screen.getByRole("button", "Cancel plan").tap();

      await screen
        .getByRole("region", "Cancel plan")
        .getByRole("button", "Cancel plan")
        .tap();

      await expect(screen.getByRole("button", "Choose Pro")).toBeVisible();
    });
  });
});
