import type { Screen } from "e2e";
import { expect } from "e2e";

import { saveThisDevice } from "../support/devices.ts";
import { createLink } from "../support/links.ts";
import { describe, test } from "../support/phemera.fixture.ts";
import { createTeam } from "../support/team.ts";

const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

const uniqueHost = (): string =>
  `links-${Date.now()}-${Math.floor(Math.random() * 1e6)}.acme.test`;

const openLinkPage = async (screen: Screen) => {
  await screen.getByRole("button", "Create a link").tap();
  await screen.getByRole("button", /^Customize link page/u).tap();
};

describe("link page", { tags: ["link-page"] }, () => {
  test("needs a team before it can be designed", async ({
    app,
    browser,
    screen,
    signIn,
  }) => {
    await signIn("team");
    await app.open("/");
    await saveThisDevice(screen, browser);

    await openLinkPage(screen);

    await expect(screen.getByRole("dialog", "Link page")).toContainText(
      "Create a team from the Team panel"
    );
  });

  describe("with a team", () => {
    test.beforeEach(async ({ app, browser, screen, signIn }) => {
      await signIn("team");
      await app.open("/");
      await saveThisDevice(screen, browser);
      await createTeam(screen, browser, "Acme");
    });

    test("saves a title for the team's link page", async ({ screen }) => {
      await openLinkPage(screen);

      await screen.getByRole("textbox", "Title").fill("Acme Drops");
      await screen.getByRole("button", "Save").tap();

      await expect(
        screen.getByRole("status").filter({ hasText: "Link page saved" })
      ).toBeVisible();
      await expect(
        screen
          .getByRole("region", "Link page design")
          .getByRole("complementary")
      ).toContainText("Acme Drops");
    });

    test("uploads a logo for the link page", async ({ screen }) => {
      await openLinkPage(screen);

      await screen.getByLabel("Upload attachments").first().setInputFiles({
        buffer: ONE_PIXEL_PNG,
        mimeType: "image/png",
        name: "logo.png",
      });

      await expect(
        screen
          .getByRole("region", "Link page design")
          .getByRole("complementary")
          .getByRole("image", "Sender logo")
      ).toBeVisible();
    });

    test("removes an uploaded logo", async ({ screen }) => {
      await openLinkPage(screen);
      await screen.getByLabel("Upload attachments").first().setInputFiles({
        buffer: ONE_PIXEL_PNG,
        mimeType: "image/png",
        name: "logo.png",
      });

      await screen.getByRole("button", "Remove Logo").tap();

      await expect(
        screen
          .getByRole("region", "Link page design")
          .getByRole("complementary")
          .getByRole("image", "Phemera")
      ).toBeVisible();
    });

    test("counts the characters of the title", async ({ screen }) => {
      await openLinkPage(screen);

      await screen.getByRole("textbox", "Title").fill("Acme Drops");

      await expect(screen.getByRole("dialog", "Link page")).toContainText(
        "10/60"
      );
    });

    test("shows the saved title to people who open a team link", async ({
      app,
      browser,
      screen,
    }) => {
      await openLinkPage(screen);
      await screen.getByRole("textbox", "Title").fill("Acme Drops");
      await screen.getByRole("button", "Save").tap();
      await screen
        .getByRole("status")
        .filter({ hasText: "Link page saved" })
        .waitFor();
      await browser.keyboard.press("Escape");
      await screen
        .getByRole("dialog", "Link page")
        .waitFor({ state: "hidden" });
      const url = await createLink(screen, browser, {
        kind: "message",
        text: "Branded hello",
      });
      await app.clearState();

      await app.open(url);

      await expect(screen.getByRole("complementary")).toContainText(
        "Acme Drops"
      );
      await expect(screen.getByRole("main")).toContainText("Branded hello");
    });

    test("previews unsaved changes to the link page", async ({
      browser,
      screen,
    }) => {
      await openLinkPage(screen);
      await screen.getByRole("textbox", "Title").fill("Draft Title");

      await screen.getByRole("button", "Preview link page").tap();

      await expect(
        screen.getByRole("heading", "Link page preview")
      ).toBeVisible();
      await expect(
        browser.frameLocator("iframe").getByText("Draft Title")
      ).toBeVisible();
    });

    test("connects a custom domain", async ({ screen }) => {
      await openLinkPage(screen);
      const host = uniqueHost();

      await screen.getByRole("textbox", "Hostname").fill(host);
      await screen.getByRole("button", "Connect").tap();

      const domain = screen.getByRole("listitem").filter({ hasText: host });
      await expect(domain).toContainText("Active");
      await expect(screen.getByRole("dialog", "Link page")).toContainText(
        "You’re using all 1 domain your plan covers."
      );
    });

    test("puts new links on the custom domain", async ({ browser, screen }) => {
      await openLinkPage(screen);
      const host = uniqueHost();
      await screen.getByRole("textbox", "Hostname").fill(host);
      await screen.getByRole("button", "Connect").tap();
      await screen
        .getByRole("listitem")
        .filter({ hasText: "Active" })
        .waitFor();
      await browser.keyboard.press("Escape");
      await screen
        .getByRole("dialog", "Link page")
        .waitFor({ state: "hidden" });

      const url = await createLink(screen, browser, {
        destination: "http://localhost:3100/about",
        kind: "url",
      });

      expect(new URL(url).hostname).toBe(host);
      expect(new URL(url).pathname).toMatch(/^\/s\/[A-Z0-9]{7}$/u);
    });

    test("removes a custom domain", async ({ screen }) => {
      await openLinkPage(screen);
      const host = uniqueHost();
      await screen.getByRole("textbox", "Hostname").fill(host);
      await screen.getByRole("button", "Connect").tap();
      const domain = screen.getByRole("listitem").filter({ hasText: host });

      await domain.getByRole("button", "Remove").tap();

      await expect(screen.getByRole("dialog", "Link page")).toContainText(
        "0 of 1 domain"
      );
    });
  });
});
