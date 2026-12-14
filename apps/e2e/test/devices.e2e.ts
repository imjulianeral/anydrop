import { expect } from "e2e";

import { callTool, tokenFromCommand } from "../support/mcp.ts";
import { describe, test } from "../support/phemera.fixture.ts";

describe("your devices", { tags: ["devices"] }, () => {
  test("asks a free account for the Pro plan", async ({
    app,
    screen,
    signIn,
  }) => {
    await signIn("free");
    await app.open("/");

    await screen.getByRole("button", "Your devices").tap();

    await expect(
      screen.getByRole("heading", "Your devices need the Pro plan")
    ).toBeVisible();
  });

  describe("on a Pro account", () => {
    test.beforeEach(async ({ app, screen, signIn }) => {
      await signIn("pro");
      await app.open("/");
      await screen.getByRole("button", "Your devices").tap();
    });

    test("saves this device to the account", async ({ screen }) => {
      await screen.getByRole("button", "Save this device").tap();

      await expect(
        screen
          .getByRole("status")
          .filter({ hasText: "is now saved to your account" })
      ).toBeVisible();
      await expect(screen.getByRole("dialog", "Your devices")).toContainText(
        "Saved to your account"
      );
    });

    test("needs this device saved before adding nearby ones", async ({
      screen,
    }) => {
      await expect(screen.getByRole("dialog", "Your devices")).toContainText(
        "Save this device first. Only a saved device can add your other devices to your account."
      );
    });

    test("renames this device", async ({ screen }) => {
      await screen.getByRole("button", "Save this device").tap();
      await screen.getByRole("button", "Edit this device's name").tap();

      await screen.getByRole("textbox", /name/u).fill("Desk Laptop");
      await screen.getByRole("textbox", /name/u).press("Enter");

      await expect(screen.getByRole("dialog", "Your devices")).toContainText(
        "Desk Laptop"
      );
      await expect(
        screen.getByRole("button", /^This device: Desk Laptop, connected/u)
      ).toBeVisible();
    });

    test("asks a nearby device to confirm before saving it", async ({
      peer,
      screen,
    }) => {
      await screen.getByRole("button", "Save this device").tap();
      await screen
        .getByRole("listitem")
        .filter({ hasText: peer.name })
        .getByRole("button", "Save")
        .tap();

      await screen.getByRole("button", "Send request").tap();

      await expect(
        screen.getByRole("listitem").filter({ hasText: peer.name })
      ).toContainText(`Waiting for confirmation on ${peer.name}…`);
    });

    test("saves a nearby device once it confirms", async ({ peer, screen }) => {
      await screen.getByRole("button", "Save this device").tap();
      await screen
        .getByRole("listitem")
        .filter({ hasText: peer.name })
        .getByRole("button", "Save")
        .tap();
      await screen.getByRole("button", "Send request").tap();

      await peer.answerClaim("accept");

      await expect(
        screen.getByRole("list", "Saved devices").getByRole("listitem")
      ).toContainText(peer.name);
    });

    test("reports a nearby device that declines", async ({ peer, screen }) => {
      await screen.getByRole("button", "Save this device").tap();
      await screen
        .getByRole("listitem")
        .filter({ hasText: peer.name })
        .getByRole("button", "Save")
        .tap();
      await screen.getByRole("button", "Send request").tap();

      await peer.answerClaim("decline");

      await expect(
        screen.getByRole("status").filter({ hasText: "Request declined" })
      ).toBeVisible();
    });

    test("removes a saved device from the account", async ({
      peer,
      screen,
    }) => {
      await screen.getByRole("button", "Save this device").tap();
      await screen
        .getByRole("listitem")
        .filter({ hasText: peer.name })
        .getByRole("button", "Save")
        .tap();
      await screen.getByRole("button", "Send request").tap();
      await peer.answerClaim("accept");
      await screen.getByRole("list", "Saved devices").waitFor();

      await screen
        .getByRole("button", `Remove ${peer.name} from your account`)
        .tap();

      await expect(screen.getByRole("list", "Saved devices")).toBeHidden();
    });

    test("keeps AI assistants for the Team plan", async ({ screen }) => {
      await expect(screen.getByRole("dialog", "Your devices")).toContainText(
        "It comes with the Team plan."
      );
    });
  });

  describe("AI assistants", () => {
    test.beforeEach(async ({ app, screen, signIn }) => {
      await signIn("team");
      await app.open("/");
      await screen.getByRole("button", "Your devices").tap();
      await screen.getByRole("button", "Save this device").tap();
    });

    test("creates MCP access for an assistant", async ({ screen }) => {
      await screen.getByRole("button", "Create access").tap();

      const dialog = screen.getByRole("dialog", "Your devices");
      await expect(dialog).toContainText("Access for Claude is ready.");
      await expect(
        dialog.getByText(/^claude mcp add --transport http phemera/u)
      ).toBeVisible();
    });

    test("lets an assistant message this device over MCP", async ({
      network,
      screen,
    }) => {
      await screen.getByRole("button", "Create access").tap();
      const command = await screen
        .getByText(/^claude mcp add --transport http phemera/u)
        .textContent();
      const token = tokenFromCommand(command ?? "");
      const devices = await callTool(network, token, "list_devices");
      const device = /"id":\s*"(?<id>[0-9a-f-]{36})"/u.exec(
        devices.content[0]?.text ?? ""
      )?.groups?.id;

      await callTool(network, token, "send_message", {
        device_id: device,
        text: "Summary is ready",
      });

      await expect(
        screen.getByRole("link", "Open message from Claude: Secret message")
      ).toBeVisible();
    });
  });
});
