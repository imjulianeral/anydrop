import { expect } from "e2e";

import { saveThisDevice, thisDeviceName } from "../support/devices.ts";
import { createLink } from "../support/links.ts";
import { describe, test } from "../support/phemera.fixture.ts";

describe("dashboard", { tags: ["dashboard"] }, () => {
  test("asks a Pro account for the Team plan", async ({
    app,
    screen,
    signIn,
  }) => {
    await signIn("pro");
    await app.open("/");

    await screen.getByRole("button", "Dashboard").tap();

    await expect(screen.getByRole("dialog")).toContainText("Team");
    await expect(screen.getByRole("heading", "Activity")).toBeHidden();
  });

  test("opens from its old /dashboard address", async ({
    app,
    browser,
    screen,
    signIn,
  }) => {
    await signIn("team");

    await app.open("/dashboard");

    await expect(browser).toHaveURL("/?panel=dashboard");
    await expect(screen.getByRole("heading", "Dashboard")).toBeVisible();
  });

  describe("on a Team account", () => {
    test.beforeEach(async ({ app, browser, screen, signIn }) => {
      await signIn("team");
      await app.open("/");
      await saveThisDevice(screen, browser);
    });

    test("starts empty for a new account", async ({ screen }) => {
      await screen.getByRole("button", "Dashboard").tap();

      const dashboard = screen.getByRole("dialog", "Dashboard");
      await expect(
        dashboard.getByRole("heading", "Nothing shared yet")
      ).toBeVisible();
      await expect(
        dashboard.getByRole("heading", "No live links")
      ).toBeVisible();
    });

    test("offers a first drop from the empty state", async ({ screen }) => {
      await screen.getByRole("button", "Dashboard").tap();

      await screen.getByRole("button", "Create your first drop").tap();

      await expect(screen.getByRole("group", "Link type")).toBeVisible();
    });

    test("lists this device among the saved devices", async ({ screen }) => {
      const name = await thisDeviceName(screen);

      await screen.getByRole("button", "Dashboard").tap();

      await expect(
        screen.getByRole("listitem").filter({ hasText: name })
      ).toContainText("Online");
    });

    test("counts a link that was created", async ({ browser, screen }) => {
      await createLink(screen, browser, {
        destination: "http://localhost:3100/about",
        kind: "url",
      });
      await browser.keyboard.press("Escape");

      await screen.getByRole("button", "Dashboard").tap();

      const byType = screen.getByRole("dialog", "Dashboard");
      await expect(byType.getByRole("button", "URL 1")).toBeVisible();
      await expect(byType.getByRole("heading", "No live links")).toBeHidden();
    });

    test("lists a live link", async ({ browser, screen }) => {
      await createLink(screen, browser, {
        destination: "http://localhost:3100/about",
        kind: "url",
      });
      await browser.keyboard.press("Escape");

      await screen.getByRole("button", "Dashboard").tap();

      await expect(screen.getByRole("dialog", "Dashboard")).toContainText(
        "http://localhost:3100/about"
      );
    });

    test("filters the dashboard by link type", async ({ screen }) => {
      await screen.getByRole("button", "Dashboard").tap();

      await screen.getByRole("tab", "URL").tap();

      await expect(screen.getByRole("tab", "URL")).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });

    test("changes the dashboard period", async ({ screen }) => {
      await screen.getByRole("button", "Dashboard").tap();

      await screen.getByRole("tab", "7d").tap();

      await expect(screen.getByRole("tab", "7d")).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });
  });
});
