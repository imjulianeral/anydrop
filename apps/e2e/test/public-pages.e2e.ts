import { expect } from "e2e";

import { describe, test } from "../support/phemera.fixture.ts";

const pages = [
  {
    heading: "Sharing, with privacy built in.",
    path: "/about",
    section: "Why end-to-end encryption",
    title: /About/u,
  },
  {
    heading: "Security is not a mode.",
    path: "/security",
    section: "Keys stay off the server.",
    title: "Security: how Phemera encrypts your files",
  },
  {
    heading: "Privacy notice",
    path: "/privacy",
    section: "Your rights",
    title: "Privacy notice | Phemera",
  },
  {
    heading: "Terms of service",
    path: "/terms",
    section: "What’s not allowed",
    title: "Terms of service | Phemera",
  },
  {
    heading: "Aviso de privacidad",
    path: "/es/privacidad",
    section: "Derechos ARCO y revocación del consentimiento",
    title: "Aviso de privacidad | Phemera",
  },
  {
    heading: "Términos del servicio",
    path: "/es/terminos",
    section: "Lo que no está permitido",
    title: "Términos del servicio | Phemera",
  },
];

describe("public pages", { tags: ["public"] }, () => {
  test.each(pages)(
    "renders $path",
    async ({ heading, path, section, title }, { app, browser, screen }) => {
      await app.open(path);

      await expect(screen.getByRole("heading", heading)).toBeVisible();
      await expect(screen.getByRole("heading", section)).toBeVisible();
      await expect(browser).toHaveTitle(title);
    }
  );

  test.each([
    { link: "Pricing", path: "/pricing" },
    { link: "Privacy", path: "/privacy" },
    { link: "Terms", path: "/terms" },
  ])(
    "links to $link from the security page",
    async ({ link, path }, { app, browser, screen }) => {
      await app.open("/security");

      await screen
        .getByRole("navigation", "About Phemera")
        .getByRole("link", link)
        .tap();

      await expect(browser).toHaveURL(path);
    }
  );

  test("returns home from a docs page", async ({ app, browser, screen }) => {
    await app.open("/about");

    await screen.getByRole("link", "Home").tap();

    await expect(browser).toHaveURL("/");
    await expect(
      screen.getByRole("heading", "Your sharing space")
    ).toBeVisible();
  });
});
