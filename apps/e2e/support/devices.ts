import type { Browser } from "@e2e-dev/web";
import type { Screen } from "e2e";

import type { PeerInfo, RemotePeer } from "./peer.ts";

export const saveThisDevice = async (
  screen: Screen,
  browser: Browser
): Promise<void> => {
  await screen.getByRole("button", "Your devices").tap();
  await screen.getByRole("button", "Save this device").tap();
  await screen
    .getByRole("status")
    .filter({ hasText: "is now saved to your account" })
    .waitFor();
  await browser.keyboard.press("Escape");
  await screen.getByRole("dialog", "Your devices").waitFor({ state: "hidden" });
};

const SELF_LABEL = /^This device: (?<name>.+), connected/u;

export const thisDeviceName = async (screen: Screen): Promise<string> => {
  const label = await screen
    .getByRole("button", SELF_LABEL)
    .getAttribute("aria-label");
  return SELF_LABEL.exec(label ?? "")?.groups?.name ?? "";
};

export const connectedSelf = async (
  screen: Screen,
  peer: RemotePeer
): Promise<PeerInfo> => {
  await screen.getByRole("button", /^This device: .+, connected\./u).waitFor();
  return await peer.waitForPeer(await thisDeviceName(screen));
};
