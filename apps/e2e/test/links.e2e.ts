import { readFile } from "node:fs/promises";

import { expect } from "e2e";

import { saveThisDevice } from "../support/devices.ts";
import { createLink, fillLinkForm } from "../support/links.ts";
import { describe, test } from "../support/phemera.fixture.ts";
import { webUrl } from "../support/stack.config.ts";

const LINK_PASSWORD = "correct horse battery";

describe("links", { tags: ["links"] }, () => {
  describe("plan gate", () => {
    test("asks a guest for the Pro plan", async ({ app, screen }) => {
      await app.open("/");

      await screen.getByRole("button", "Create a link").tap();

      await expect(
        screen.getByRole("heading", "Links need the Pro plan")
      ).toBeVisible();
    });

    test("asks a free account for the Pro plan", async ({
      app,
      screen,
      signIn,
    }) => {
      await signIn("free");
      await app.open("/");

      await screen.getByRole("button", "Create a link").tap();

      await expect(
        screen.getByRole("heading", "Links need the Pro plan")
      ).toBeVisible();
    });

    test("asks a Pro account to save its device before creating a link", async ({
      app,
      screen,
      signIn,
    }) => {
      await signIn("pro");
      await app.open("/");
      await screen.getByRole("button", "Create a link").tap();
      const prompt = screen.getByRole(
        "region",
        "Save this device to create links"
      );

      await prompt.getByRole("button", "Save this device").tap();
      await expect(prompt).toBeHidden();
      const linkTypes = screen
        .getByRole("region", "Create a link")
        .getByRole("group", "Link type");
      await linkTypes.waitFor();
      await linkTypes.getByRole("button", "Shorten URL").tap();
      await linkTypes.waitFor({ state: "hidden" });
      await screen
        .getByRole("textbox", "Destination URL")
        .fill(`${webUrl}/about`);
      await screen
        .getByRole("region", "Create a link")
        .getByRole("button", "Shorten URL")
        .tap();

      await expect(
        screen.getByRole("status").filter({ hasText: "Short link created" })
      ).toBeVisible();
    });
  });

  describe("on a Pro account", () => {
    test.beforeEach(async ({ app, browser, screen, signIn }) => {
      await signIn("pro");
      await app.open("/");
      await saveThisDevice(screen, browser);
    });

    test("offers three kinds of link", async ({ screen }) => {
      await screen.getByRole("button", "Create a link").tap();

      const kinds = screen.getByRole("group", "Link type");
      await expect(kinds.getByRole("button")).toHaveText([
        "Shorten URL",
        "Message",
        "Files",
      ]);
    });

    test("shortens a URL and shows its QR code", async ({ screen }) => {
      await fillLinkForm(screen, {
        destination: `${webUrl}/about`,
        kind: "url",
      });

      await screen
        .getByRole("region", "Create a link")
        .getByRole("button", "Shorten URL")
        .last()
        .tap();

      await expect(
        screen.getByRole(
          "image",
          /^QR code for http:\/\/localhost:3100\/s\/[A-Z0-9]{7}$/u
        )
      ).toBeVisible();
      await expect(
        screen.getByRole("status").filter({ hasText: "Short link created" })
      ).toBeVisible();
    });

    test("copies a message link with its key after the #", async ({
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        kind: "message",
        text: "The vault code is 0451",
      });

      expect(url).toMatch(
        /^http:\/\/localhost:3100\/s\/[A-Z0-9]{7}#[A-Za-z0-9_-]{43}$/u
      );
    });

    test("keeps the create button disabled until there is a destination", async ({
      screen,
    }) => {
      await screen.getByRole("button", "Create a link").tap();

      await screen.getByRole("button", "Shorten URL").tap();

      await expect(
        screen
          .getByRole("region", "Create a link")
          .getByRole("button", "Shorten URL")
          .last()
      ).toBeDisabled();
    });

    test("lists a new link in the link history", async ({
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await screen.getByRole("button", "Back to link options").tap();

      await screen.getByRole("button", "Link history").tap();

      await expect(
        screen.getByRole("group", `${webUrl}/security`)
      ).toContainText(url);
    });

    test("counts a single link in the singular", async ({
      browser,
      screen,
    }) => {
      await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await screen.getByRole("button", "Back to link options").tap();

      await screen.getByRole("button", "Link history").tap();

      await expect(
        screen.getByRole("dialog", "Link history").getByText(/^1 links?$/u)
      ).toHaveText("1 link");
    });

    test("deletes a link from the link history", async ({
      browser,
      screen,
    }) => {
      await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await screen.getByRole("button", "Back to link options").tap();
      await screen.getByRole("button", "Link history").tap();
      const actions = screen.getByRole(
        "button",
        `Actions for ${webUrl}/security`
      );
      await actions.focus();
      await actions.press("ArrowRight");

      await screen.getByRole("button", `Delete ${webUrl}/security`).tap();

      await expect(
        screen.getByRole("status").filter({ hasText: "Link deleted" })
      ).toBeVisible();
      await expect(screen.getByRole("dialog", "Link history")).toContainText(
        "Your links will appear here."
      );
    });

    test("stops opening a deleted link", async ({ app, browser, screen }) => {
      const url = await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await screen.getByRole("button", "Back to link options").tap();
      await screen.getByRole("button", "Link history").tap();
      const actions = screen.getByRole(
        "button",
        `Actions for ${webUrl}/security`
      );
      await actions.focus();
      await actions.press("ArrowRight");
      await screen.getByRole("button", `Delete ${webUrl}/security`).tap();
      await screen
        .getByRole("status")
        .filter({ hasText: "Link deleted" })
        .waitFor();
      await app.clearState();

      await app.open(url);

      await expect(
        screen.getByRole("heading", "This link is unavailable")
      ).toBeVisible();
    });

    test("counts a view when someone opens the link", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await app.open(url);
      await screen.getByRole("heading", "Security is not a mode.").waitFor();
      await app.open("/");
      await screen.getByRole("button", "Create a link").tap();

      await screen.getByRole("button", "Link history").tap();

      await expect(
        screen
          .getByRole("group", `${webUrl}/security`)
          .getByRole("button", /^1 view/u)
      ).toBeVisible();
    });

    test("shows a link's activity with its QR code", async ({
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await screen.getByRole("button", "Back to link options").tap();
      await screen.getByRole("button", "Link history").tap();
      const actions = screen.getByRole(
        "button",
        `Actions for ${webUrl}/security`
      );
      await actions.focus();
      await actions.press("ArrowLeft");

      await screen
        .getByRole("button", `View charts for ${webUrl}/security`)
        .tap();

      const activity = screen.getByRole("dialog", "Link activity");
      await expect(activity.getByRole("heading", "Totals")).toBeVisible();
      await expect(
        activity.getByRole("image", `QR code for ${url}`)
      ).toBeVisible();
    });

    test("downloads a link's QR code as SVG", async ({ browser, screen }) => {
      await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });

      const download = await browser.waitForDownload(async () => {
        await screen.getByRole("button", "Download the QR code as SVG").tap();
      });

      expect(download.suggestedFilename).toMatch(/\.svg$/u);
      expect(await readFile(download.absolutePath, "utf-8")).toContain("<svg");
    });

    test("starts with an empty link history", async ({ screen }) => {
      await screen.getByRole("button", "Create a link").tap();

      await screen.getByRole("button", "Link history").tap();

      const history = screen.getByRole("dialog", "Link history");
      await expect(history).toContainText("0 links");
      await expect(history).toContainText("Your links will appear here.");
    });
  });
});

describe("opening a link", { tags: ["links"] }, () => {
  test("shows an unknown code as unavailable", async ({ app, screen }) => {
    await app.open("/s/ZZZZZZZ");

    await expect(
      screen.getByRole("heading", "This link is unavailable")
    ).toBeVisible();
    await expect(screen.getByRole("link", "Back to Phemera")).toBeVisible();
  });

  describe("created on a Pro account", () => {
    test.beforeEach(async ({ app, browser, screen, signIn }) => {
      await signIn("pro");
      await app.open("/");
      await saveThisDevice(screen, browser);
    });

    test("redirects a short URL to its destination", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        destination: `${webUrl}/security`,
        kind: "url",
      });
      await app.clearState();

      await app.open(url);

      await expect(browser).toHaveURL("/security");
      await expect(
        screen.getByRole("heading", "Security is not a mode.")
      ).toBeVisible();
    });

    test("decrypts a message link with the key in the URL", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        kind: "message",
        text: "The vault code is 0451",
      });
      await app.clearState();

      await app.open(url);

      await expect(
        screen.getByRole("heading", "A Secret for you.")
      ).toBeVisible();
      await expect(
        screen.getByRole("main").getByText("The vault code is 0451")
      ).toBeVisible();
    });

    test("explains a message link that lost its key", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        kind: "message",
        text: "The vault code is 0451",
      });
      await app.clearState();

      await app.open(url.split("#")[0] ?? url);

      await expect(
        screen.getByRole("heading", "This link is missing its key")
      ).toBeVisible();
      await expect(screen.getByRole("main")).not.toContainText(
        "The vault code is 0451"
      );
    });

    test("downloads a file link decrypted", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        files: [
          {
            buffer: Buffer.from("line one\nline two\n"),
            mimeType: "text/plain",
            name: "agenda.txt",
          },
        ],
        kind: "files",
      });
      await app.clearState();
      await app.open(url);

      const download = await browser.waitForDownload(async () => {
        await screen.getByRole("button", /^Download/u).tap();
      });

      expect(download.suggestedFilename).toBe("agenda.txt");
      expect(await readFile(download.absolutePath, "utf-8")).toBe(
        "line one\nline two\n"
      );
    });

    test("locks a password-protected short URL", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(
        screen,
        browser,
        { destination: `${webUrl}/security`, kind: "url" },
        { password: LINK_PASSWORD }
      );
      await app.clearState();

      await app.open(url);

      await expect(
        screen.getByRole("heading", "This link is locked.")
      ).toBeVisible();
      await expect(screen.getByRole("button", "Open link")).toBeDisabled();
    });

    test("opens a password-protected short URL with the right password", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(
        screen,
        browser,
        { destination: `${webUrl}/security`, kind: "url" },
        { password: LINK_PASSWORD }
      );
      await app.clearState();
      await app.open(url);

      await screen.getByLabel("Password").fill(LINK_PASSWORD);
      await screen.getByRole("button", "Open link").tap();

      await expect(browser).toHaveURL("/security");
    });

    test("refuses a wrong link password", async ({ app, browser, screen }) => {
      const url = await createLink(
        screen,
        browser,
        { destination: `${webUrl}/security`, kind: "url" },
        { password: LINK_PASSWORD }
      );
      await app.clearState();
      await app.open(url);

      await screen.getByLabel("Password").fill("wrong horse battery");
      await screen.getByRole("button", "Open link").tap();

      await expect(screen.getByRole("alert")).toBeVisible();
      await expect(
        screen.getByRole("heading", "This link is locked.")
      ).toBeVisible();
    });

    test("opens a password-protected message with the right password", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(
        screen,
        browser,
        { kind: "message", text: "Behind two locks" },
        { password: LINK_PASSWORD }
      );
      await app.clearState();
      await app.open(url);

      await screen.getByLabel("Password").fill(LINK_PASSWORD);
      await screen.getByRole("button", "Open link").tap();

      await expect(
        screen.getByRole("main").getByText("Behind two locks")
      ).toBeVisible();
    });

    test("zips several files into one link", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(screen, browser, {
        files: [
          { buffer: Buffer.from("A"), mimeType: "text/plain", name: "a.txt" },
          { buffer: Buffer.from("B"), mimeType: "text/plain", name: "b.txt" },
        ],
        kind: "files",
      });
      await app.clearState();
      await app.open(url);

      const download = await browser.waitForDownload(async () => {
        await screen.getByRole("button", "Download").tap();
      });

      expect(download.suggestedFilename).toMatch(/\.zip$/u);
      const archive = await readFile(download.absolutePath);
      expect(archive.subarray(0, 2).toString()).toBe("PK");
    });

    test("stops opening a link after its open limit", async ({
      app,
      browser,
      screen,
    }) => {
      const url = await createLink(
        screen,
        browser,
        { kind: "message", text: "Read once" },
        { limit: { label: "Open limit", option: "1 open" } }
      );
      await app.clearState();
      await app.open(url);
      await screen.getByRole("main").getByText("Read once").waitFor();

      await app.open(url);

      await expect(
        screen.getByRole("heading", "This link is unavailable")
      ).toBeVisible();
    });
  });
});
