import { expect } from "e2e";

import { linkFromEmail, uniqueEmail } from "../support/mailbox.ts";
import { describe, test } from "../support/phemera.fixture.ts";

describe("pricing", { tags: ["pricing"] }, () => {
  test("shows monthly prices first", async ({ app, screen }) => {
    await app.open("/pricing");

    await expect(screen.getByRole("tab", "Monthly")).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect(screen.getByRole("row", /^Price /u)).toContainText(
      "or $40 a year"
    );
  });

  test("switches to yearly prices", async ({ app, screen }) => {
    await app.open("/pricing");

    await screen.getByRole("tab", "Yearly").tap();

    await expect(screen.getByRole("row", /^Price /u)).toContainText(
      "2 months free"
    );
  });

  test("compares what each plan includes", async ({ app, screen }) => {
    await app.open("/pricing");

    await expect(
      screen.getByRole("row", /^Short links to URLs, files and messages/u)
    ).toContainText("Not included Included Included Included");
    await expect(screen.getByRole("row", /^Largest file/u)).toContainText(
      "2 GB 10 GB 100 GB 500 GB"
    );
  });

  test("starts free sharing from the free column", async ({
    app,
    browser,
    screen,
  }) => {
    await app.open("/pricing");

    await screen.getByRole("link", "Start sharing for free").tap();

    await expect(browser).toHaveURL("/");
  });

  test("opens account creation when a plan is chosen", async ({
    app,
    screen,
  }) => {
    await app.open("/pricing");

    await screen.getByRole("link", "Choose Pro").tap();

    await expect(
      screen.getByRole("heading", "Create your Phemera account")
    ).toBeVisible();
    await expect(screen.getByRole("tab", "Create account")).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  test("resumes the chosen plan after signing up", async ({ app, screen }) => {
    const email = uniqueEmail("chooser");
    await app.open("/pricing");
    await screen.getByRole("link", "Choose Pro").tap();
    await screen.getByRole("button", "Sign up with email").tap();
    await screen.getByRole("textbox", "Your name").fill("Plan Chooser");
    await screen.getByRole("textbox", "Email").fill(email);
    await screen.getByLabel("Password").fill("chooser-password-1234");
    await screen.getByRole("button", "Create account").tap();
    await screen.getByRole("heading", "Check your inbox").waitFor();
    const link = await linkFromEmail(email, /^Confirm your email/u);
    await app.open(`${link.pathname}${link.hash}`);
    await screen.getByRole("button", "Confirm email").tap();

    await screen.getByRole("link", "Open Phemera").tap();
    await screen.getByRole("heading", "Plan & billing").waitFor();

    await screen.getByRole("button", "Choose Pro").tap();

    await expect(screen.getByRole("region", "Current plan")).toContainText(
      "0 KB of 100 GB in live transfers"
    );
  });
});
