import { expect } from "e2e";

import { saveThisDevice } from "../support/devices.ts";
import { describe, test } from "../support/phemera.fixture.ts";
import { createGroup } from "../support/team.ts";

describe("groups", { tags: ["groups"] }, () => {
  test("asks a Pro account for the Team plan", async ({
    app,
    screen,
    signIn,
  }) => {
    await signIn("pro");
    await app.open("/");

    await screen.getByRole("button", "Groups").tap();

    await expect(screen.getByRole("dialog")).toContainText("Team");
    await expect(screen.getByRole("button", "Create a group")).toBeHidden();
  });

  describe("on a Team account", () => {
    test.beforeEach(async ({ app, browser, screen, signIn }) => {
      await signIn("team");
      await app.open("/");
      await saveThisDevice(screen, browser);
    });

    test("starts with no groups", async ({ screen }) => {
      await screen.getByRole("button", "Groups").tap();

      await expect(screen.getByRole("dialog", "Your groups")).toContainText(
        "No groups yet."
      );
    });

    test("keeps create disabled until the group has a name", async ({
      peer,
      screen,
    }) => {
      await screen.getByRole("button", "Groups").tap();
      await screen.getByRole("button", "Create a group").tap();

      await screen.getByRole("checkbox", peer.name).check();

      await expect(
        screen
          .getByRole("dialog", "Create group")
          .getByRole("button", "Create group")
      ).toBeDisabled();
    });

    test("creates a group with a nearby device", async ({ peer, screen }) => {
      await screen.getByRole("button", "Groups").tap();
      await screen.getByRole("button", "Create a group").tap();
      await screen.getByRole("textbox", "Group name").fill("Studio");
      await screen.getByRole("checkbox", peer.name).check();

      await screen.getByRole("button", "Create group").tap();

      const members = screen.getByRole("list", "Group devices");
      await expect(screen.getByRole("heading", "Manage Studio")).toBeVisible();
      await expect(members).toContainText(peer.name);
      await expect(members).toContainText("(you)");
    });

    test("lists a new group in the groups panel", async ({
      browser,
      peer,
      screen,
    }) => {
      await createGroup(screen, browser, "Studio", peer.name);

      await screen.getByRole("button", "Groups").tap();

      await expect(
        screen.getByRole("button", "Studio 2 participants")
      ).toBeVisible();
    });

    test("shows a group in the sharing space under the groups filter", async ({
      browser,
      peer,
      screen,
    }) => {
      await createGroup(screen, browser, "Studio", peer.name);
      await screen.getByRole("button", /^Show: /u).tap();

      await screen
        .getByRole("group", "Show")
        .getByRole("button", "Groups")
        .tap();

      await expect(
        screen.getByRole("button", "Share with Studio group")
      ).toBeVisible();
    });

    test("sends an encrypted message to every device in a group", async ({
      browser,
      peer,
      screen,
    }) => {
      await createGroup(screen, browser, "Studio", peer.name);
      await screen.getByRole("button", /^Show: /u).tap();
      await screen
        .getByRole("group", "Show")
        .getByRole("button", "Groups")
        .tap();
      await screen.getByRole("button", "Share with Studio group").tap();
      await screen.getByRole("menuitem", "Send").tap();
      await screen.getByRole("button", "Message").tap();

      await screen
        .getByRole("textbox", "Text to share")
        .fill("Standup moved to 10");
      await screen.getByRole("button", "Send prompt").tap();

      await expect
        .poll(async () => await peer.receivedInGroup("Studio"), {
          timeout: 15_000,
        })
        .toEqual([{ body: "Standup moved to 10", kind: "text" }]);
    });

    test("removes a device from a group", async ({ browser, peer, screen }) => {
      await createGroup(screen, browser, "Studio", peer.name);
      await screen.getByRole("button", "Groups").tap();
      await screen.getByRole("button", "Studio 2 participants").tap();

      await screen.getByRole("button", `Remove ${peer.name} from Studio`).tap();

      await expect(screen.getByRole("list", "Group devices")).not.toContainText(
        peer.name
      );
    });

    test("renames a group", async ({ browser, peer, screen }) => {
      await createGroup(screen, browser, "Studio", peer.name);
      await screen.getByRole("button", "Groups").tap();
      await screen.getByRole("button", "Studio 2 participants").tap();
      await screen.getByRole("button", "Rename group").tap();

      await screen.getByRole("textbox", /name/u).fill("Workshop");
      await screen.getByRole("textbox", /name/u).press("Enter");

      await expect(
        screen.getByRole("heading", "Manage Workshop")
      ).toBeVisible();
    });

    test("deletes a group", async ({ browser, peer, screen }) => {
      await createGroup(screen, browser, "Studio", peer.name);
      await screen.getByRole("button", "Groups").tap();
      await screen.getByRole("button", "Studio 2 participants").tap();

      await screen.getByRole("button", "Delete group").tap();

      await screen
        .getByRole("dialog", "Delete group")
        .getByRole("button", "Delete group")
        .tap();

      await screen.getByRole("button", "Groups").tap();
      await expect(screen.getByText("No groups yet.")).toBeVisible();
    });
  });
});
