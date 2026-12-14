import { expect } from "e2e";

import { describe, test } from "../support/phemera.fixture.ts";

describe("app shell", { tags: ["shell"] }, () => {
  test("switches to dark mode", async ({ app, browser, screen }) => {
    await app.open("/");

    await screen.getByRole("button", "Switch to dark mode").tap();

    await expect(
      screen.getByRole("button", "Switch to light mode")
    ).toBeVisible();
    await expect(browser).toHaveClass(browser.locator("html"), /\bdark\b/u);
  });

  test("remembers dark mode after a reload", async ({
    app,
    browser,
    screen,
  }) => {
    await app.open("/");
    await screen.getByRole("button", "Switch to dark mode").tap();
    await screen.getByRole("button", "Switch to light mode").waitFor();

    await browser.reload();

    await expect(
      screen.getByRole("button", "Switch to light mode")
    ).toBeVisible();
    await expect(browser).toHaveClass(browser.locator("html"), /\bdark\b/u);
  });

  test("filters the space to local devices only", async ({ app, screen }) => {
    await app.open("/");

    await screen.getByRole("button", "Show: Local").tap();

    const filters = screen.getByRole("group", "Show");
    await expect(filters.getByRole("button", "Local")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(filters.getByRole("button", "Devices")).toBeVisible();
  });

  test("opens pricing from the dock", async ({ app, browser, screen }) => {
    await app.open("/");

    await screen
      .getByRole("navigation", "App dock")
      .getByRole("link", "Pricing")
      .tap();

    await expect(browser).toHaveURL("/pricing");
    await expect(
      screen.getByRole("heading", "Free nearby. Plans for everything farther.")
    ).toBeVisible();
  });

  test.each([
    { heading: "Security is not a mode.", link: "Security", path: "/security" },
    {
      heading: "Sharing, with privacy built in.",
      link: "About",
      path: "/about",
    },
  ])(
    "opens $link from the footer",
    async ({ heading, link, path }, { app, browser, screen }) => {
      await app.open("/");

      await screen.getByRole("contentinfo").getByRole("link", link).tap();

      await expect(browser).toHaveURL(path);
      await expect(screen.getByRole("heading", heading)).toBeVisible();
    }
  );
});
