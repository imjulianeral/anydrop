import type { Browser, WebApp } from "@e2e-dev/web";
import type { Screen } from "e2e";
import { expect } from "e2e";

import { createAccount, switchAccount } from "../support/accounts.ts";
import { saveThisDevice } from "../support/devices.ts";
import { linkFromEmail } from "../support/mailbox.ts";
import { describe, test } from "../support/phemera.fixture.ts";
import { createTeam } from "../support/team.ts";

const joinAsNewMember = async ({
  app,
  browser,
  network,
  screen,
}: {
  app: WebApp;
  browser: Browser;
  network: string;
  screen: Screen;
}) => {
  const member = await createAccount(network, "free", "member");
  await screen.getByRole("button", "Team").tap();
  const team =
    (await screen
      .getByRole("region", "Team")
      .getByRole("heading")
      .first()
      .textContent()) ?? "";
  await screen.getByRole("textbox", `Invite to ${team}`).fill(member.email);
  await screen.getByRole("button", "Send invitation").tap();
  const link = await linkFromEmail(member.email, /invited you to/u);
  const owner = await browser.cookies();
  await switchAccount({ app, browser, screen }, member);
  await app.open(`${link.pathname}${link.hash}`);
  await screen.getByRole("button", `Join ${team}`).tap();
  await screen.getByRole("heading", `You joined ${team}`).waitFor();
  await switchAccount(
    { app, browser, screen },
    owner.map(({ name, value }) => ({ name, url: app.baseUrl, value }))
  );
  await app.open("/");
  return member;
};

describe("team", { tags: ["team"] }, () => {
  test("asks a Pro account for the Team plan", async ({
    app,
    screen,
    signIn,
  }) => {
    await signIn("pro");
    await app.open("/");

    await expect(
      screen.getByRole("navigation", "App dock").getByRole("button", "Team")
    ).toBeHidden();
  });

  describe("on a Team account", () => {
    test.beforeEach(async ({ app, browser, screen, signIn }) => {
      await signIn("team");
      await app.open("/");
      await saveThisDevice(screen, browser);
    });

    test("keeps create disabled until the team has a name", async ({
      screen,
    }) => {
      await screen.getByRole("button", "Team").tap();

      await expect(screen.getByRole("button", "Create team")).toBeDisabled();
    });

    test("creates a team with its owner as the only member", async ({
      screen,
    }) => {
      await screen.getByRole("button", "Team").tap();
      await screen.getByRole("textbox", "Team name").fill("Acme");

      await screen.getByRole("button", "Create team").tap();

      await expect(screen.getByRole("heading", "Acme")).toBeVisible();
      await expect(screen.getByRole("heading", "Members · 1")).toBeVisible();
      await expect(screen.getByRole("list", "Team members")).toContainText(
        "Team Owner (you)"
      );
    });

    test("renames the team", async ({ browser, screen }) => {
      await createTeam(screen, browser, "Acme");
      await screen.getByRole("button", "Team").tap();
      await screen.getByRole("button", "Edit team name").tap();

      await screen.getByRole("textbox", /name/u).fill("Acme Labs");
      await screen.getByRole("textbox", /name/u).press("Enter");

      await expect(screen.getByRole("heading", "Acme Labs")).toBeVisible();
    });

    test("invites someone by email", async ({ browser, network, screen }) => {
      await createTeam(screen, browser, "Acme");
      const invitee = await createAccount(network, "free", "invitee");
      await screen.getByRole("button", "Team").tap();

      await screen.getByRole("textbox", "Invite to Acme").fill(invitee.email);
      await screen.getByRole("button", "Send invitation").tap();

      await expect(
        screen.getByRole("list", "Pending invitations")
      ).toContainText(invitee.email);
      const link = await linkFromEmail(invitee.email, /invited you to Acme/u);
      expect(link.pathname).toMatch(/^\/join\/[0-9a-f]{64}$/u);
    });

    test("revokes a pending invitation", async ({
      browser,
      network,
      screen,
    }) => {
      await createTeam(screen, browser, "Acme");
      const invitee = await createAccount(network, "free", "revoked");
      await screen.getByRole("button", "Team").tap();
      await screen.getByRole("textbox", "Invite to Acme").fill(invitee.email);
      await screen.getByRole("button", "Send invitation").tap();

      await screen
        .getByRole("listitem")
        .filter({ hasText: invitee.email })
        .getByRole("button", "Revoke")
        .tap();

      await expect(
        screen.getByRole("list", "Pending invitations")
      ).toBeHidden();
    });

    test("lets an invited account join the team", async ({
      app,
      browser,
      network,
      screen,
    }) => {
      await createTeam(screen, browser, "Acme");
      const invitee = await createAccount(network, "free", "joiner");
      await screen.getByRole("button", "Team").tap();
      await screen.getByRole("textbox", "Invite to Acme").fill(invitee.email);
      await screen.getByRole("button", "Send invitation").tap();
      const link = await linkFromEmail(invitee.email, /invited you to Acme/u);
      await switchAccount({ app, browser, screen }, invitee);
      await app.open(`${link.pathname}${link.hash}`);

      await screen.getByRole("button", "Join Acme").tap();

      await expect(
        screen.getByRole("heading", "You joined Acme")
      ).toBeVisible();
    });

    test("lists a member who joined", async ({
      app,
      browser,
      network,
      screen,
    }) => {
      await createTeam(screen, browser, "Acme");
      const member = await joinAsNewMember({ app, browser, network, screen });

      await screen.getByRole("button", "Team").tap();

      await expect(screen.getByRole("heading", "Members · 2")).toBeVisible();
      await expect(screen.getByRole("list", "Team members")).toContainText(
        member.email
      );
    });

    test("removes a member from the team", async ({
      app,
      browser,
      network,
      screen,
    }) => {
      await createTeam(screen, browser, "Acme");
      const member = await joinAsNewMember({ app, browser, network, screen });
      await screen.getByRole("button", "Team").tap();

      await screen
        .getByRole("button", `Remove ${member.name} from the team`)
        .tap();

      await expect(screen.getByRole("heading", "Members · 1")).toBeVisible();
    });

    test("lets a member leave the team", async ({
      app,
      browser,
      network,
      screen,
    }) => {
      await createTeam(screen, browser, "Acme");
      const member = await joinAsNewMember({ app, browser, network, screen });
      await switchAccount({ app, browser, screen }, member);
      await app.open("/");
      await screen.getByRole("button", "Team").tap();
      await screen.getByRole("button", "Leave team").tap();

      await screen.getByRole("button", "Leave team").tap();

      await expect(
        screen.getByRole("navigation", "App dock").getByRole("button", "Team")
      ).toBeHidden();
    });

    test("deletes the team", async ({ browser, screen }) => {
      await createTeam(screen, browser, "Acme");
      await screen.getByRole("button", "Team").tap();

      await screen.getByRole("button", "Delete team").tap();
      await screen
        .getByText("Everyone loses access to each other's devices", {
          exact: false,
        })
        .waitFor();

      await screen.getByRole("button", "Delete team").tap();

      await expect(
        screen.getByRole("heading", "Create your team")
      ).toBeVisible();
    });
  });
});
