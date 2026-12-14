import { readFile } from "node:fs/promises";

import type { Screen } from "e2e";
import { expect } from "e2e";

import { connectedSelf, thisDeviceName } from "../support/devices.ts";
import { describe, test } from "../support/phemera.fixture.ts";

const openSendMenu = async (screen: Screen, peerName: string) => {
  await screen.getByRole("button", `Share with ${peerName}`).tap();
  await screen.getByRole("menuitem", "Send").tap();
};

describe("nearby sharing", { tags: ["nearby"] }, () => {
  test("lists a device that joins the same network", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");

    await expect(
      screen.getByRole("button", `Share with ${peer.name}`)
    ).toBeVisible();
    await expect(screen.getByRole("status")).toHaveText("1 device available");
  });

  test("shows only this test's devices on its network", async ({
    app,
    screen,
  }) => {
    await app.open("/");

    await expect(
      screen.getByRole("heading", "Waiting for another device")
    ).toBeVisible();
    await expect(screen.getByRole("status")).toHaveText("0 devices available");
  });

  test("shows this device's details", async ({ app, screen }) => {
    await app.open("/");
    const name = await thisDeviceName(screen);

    await screen
      .getByRole(
        "button",
        `This device: ${name}, connected. Show device details`
      )
      .tap();

    await expect(screen.getByRole("heading", name)).toBeVisible();
    await expect(screen.getByRole("dialog")).toContainText("Live");
  });

  test("sends an encrypted message to a nearby device", async ({
    app,
    screen,
    peer,
  }) => {
    const message = `Hello from the browser ${Date.now()}`;
    await app.open("/");
    const self = await connectedSelf(screen, peer);
    await openSendMenu(screen, peer.name);
    await screen.getByRole("button", "Message").tap();

    await screen.getByRole("textbox", "Text to share").fill(message);
    await screen.getByRole("button", "Send prompt").tap();

    await expect
      .poll(async () => await peer.received(self), { timeout: 15_000 })
      .toEqual([{ body: message, kind: "text" }]);
  });

  test("sends an encrypted file to a nearby device", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");
    const self = await connectedSelf(screen, peer);
    await openSendMenu(screen, peer.name);
    await screen.getByRole("button", "File").tap();

    await screen.getByLabel("Upload attachments").setInputFiles({
      buffer: Buffer.from("quarterly numbers"),
      mimeType: "text/plain",
      name: "report.txt",
    });
    await screen.getByRole("button", "Send files").tap();

    await expect
      .poll(async () => await peer.received(self), { timeout: 20_000 })
      .toEqual([
        { filename: "report.txt", kind: "file", text: "quarterly numbers" },
      ]);
  });

  test("notifies about a message a nearby device sent", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");
    const self = await connectedSelf(screen, peer);

    await peer.sendText(self, "Dinner at eight?");

    await expect(
      screen.getByRole("link", `Open message from ${peer.name}: Secret message`)
    ).toBeVisible();
  });

  test("decrypts an incoming message when it is opened", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");
    const self = await connectedSelf(screen, peer);
    await peer.sendText(self, "Dinner at eight?");

    await screen
      .getByRole("link", `Open message from ${peer.name}: Secret message`)
      .tap();

    const item = screen.getByRole("dialog", `Shared with ${peer.name}`);
    await expect(item.getByText("Dinner at eight?")).toBeVisible();
    await expect(item.getByRole("button", "Copy message")).toBeVisible();
  });

  test("copies an incoming message to the clipboard", async ({
    app,
    browser,
    screen,
    peer,
  }) => {
    await app.open("/");
    const self = await connectedSelf(screen, peer);
    await peer.sendText(self, "Gate code 4512");
    await screen
      .getByRole("link", `Open message from ${peer.name}: Secret message`)
      .tap();

    await screen.getByRole("button", "Copy message").tap();

    await expect
      .poll(
        async () =>
          await browser.evaluate(
            async () => await navigator.clipboard.readText()
          )
      )
      .toBe("Gate code 4512");
  });

  test("downloads an incoming file decrypted", async ({
    app,
    browser,
    screen,
    peer,
  }) => {
    await app.open("/");
    const self = await connectedSelf(screen, peer);
    await peer.sendFile(
      self,
      new File(["minutes of the meeting"], "notes.txt", { type: "text/plain" })
    );
    await screen
      .getByRole("link", `Open message from ${peer.name}: Secret file`)
      .tap();

    const download = await browser.waitForDownload(async () => {
      await screen.getByRole("button", "Download").tap();
    });

    expect(download.suggestedFilename).toBe("notes.txt");
    expect(await readFile(download.absolutePath, "utf-8")).toBe(
      "minutes of the meeting"
    );
  });

  test("keeps a sent message's expiry and open limit", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");
    await openSendMenu(screen, peer.name);
    await screen.getByRole("button", "Message").tap();
    await screen.getByRole("button", "Expires after").tap();
    await screen.getByRole("option", "1 hour").tap();
    await screen.getByRole("button", "Open limit").tap();
    await screen.getByRole("option", "1 open").tap();
    await screen.getByRole("textbox", "Text to share").fill("Short-lived note");
    await screen.getByRole("button", "Send prompt").tap();
    await expect(screen.getByRole("textbox", "Text to share")).toBeEmpty();
    await screen.getByRole("button", "Close").tap();

    await screen.getByRole("button", `Share with ${peer.name}`).tap();
    await screen.getByRole("menuitem", "Shared").tap();

    const history = screen.getByRole("region", `Shared with ${peer.name}`);
    await expect(history).toContainText("Deletes in 59m");
    await expect(history).toContainText("of 1");
  });

  test("starts with an empty history for a new device", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");
    await screen.getByRole("button", `Share with ${peer.name}`).tap();

    await screen.getByRole("menuitem", "Shared").tap();

    await expect(
      screen.getByRole("region", `Shared with ${peer.name}`)
    ).toContainText("Nothing shared yet");
  });

  test("asks for the Pro plan to save a device", async ({
    app,
    screen,
    peer,
  }) => {
    await app.open("/");
    await screen.getByRole("button", `Share with ${peer.name}`).tap();

    await screen.getByRole("menuitem", "Save").tap();

    await expect(
      screen.getByRole("heading", "Your devices need the Pro plan")
    ).toBeVisible();
  });
});
