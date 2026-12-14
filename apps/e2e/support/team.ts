import type { Browser } from "@e2e-dev/web";
import type { Screen } from "e2e";

export const createTeam = async (
  screen: Screen,
  browser: Browser,
  name: string
): Promise<void> => {
  await screen.getByRole("button", "Team").tap();
  await screen.getByRole("textbox", "Team name").fill(name);
  await screen.getByRole("button", "Create team").tap();
  await screen.getByRole("heading", name).waitFor();
  await browser.keyboard.press("Escape");
  await screen.getByRole("dialog", "Team").waitFor({ state: "hidden" });
};

export const createGroup = async (
  screen: Screen,
  browser: Browser,
  name: string,
  member: string
): Promise<void> => {
  await screen.getByRole("button", "Groups").tap();
  await screen.getByRole("button", "Create a group").tap();
  await screen.getByRole("textbox", "Group name").fill(name);
  await screen.getByRole("checkbox", member).check();
  await screen.getByRole("button", "Create group").tap();
  await screen.getByRole("heading", `Manage ${name}`).waitFor();
  await browser.keyboard.press("Escape");
  await screen
    .getByRole("dialog", `Manage ${name}`)
    .waitFor({ state: "hidden" });
};
