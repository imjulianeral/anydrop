import type { Browser } from "@e2e-dev/web";
import type { Screen } from "e2e";

export type LinkInput =
  | { kind: "url"; destination: string }
  | { kind: "message"; text: string }
  | {
      kind: "files";
      files: { name: string; mimeType: string; buffer: Buffer }[];
    };

export interface LinkOptions {
  password?: string;
  expiresAfter?: string;
  limit?: { label: "Open limit" | "Download limit"; option: string };
}

const TYPE_BUTTON = { files: "Files", message: "Message", url: "Shorten URL" };

export const fillLinkForm = async (
  screen: Screen,
  input: LinkInput,
  options: LinkOptions = {}
): Promise<void> => {
  await screen.getByRole("button", "Create a link").tap();
  await screen.getByRole("button", TYPE_BUTTON[input.kind]).tap();
  if (input.kind === "url") {
    await screen
      .getByRole("textbox", "Destination URL")
      .fill(input.destination);
  } else if (input.kind === "message") {
    await screen.getByRole("textbox", "Message").fill(input.text);
  } else {
    await screen.getByLabel("Upload attachments").setInputFiles(input.files);
  }
  if (options.expiresAfter) {
    await screen.getByRole("button", "Expires after").tap();
    await screen.getByRole("option", options.expiresAfter).tap();
  }
  if (options.limit) {
    await screen.getByRole("button", options.limit.label).tap();
    await screen.getByRole("option", options.limit.option).tap();
  }
  if (options.password) {
    await screen.getByRole("button", "Set a password").tap();
    await screen.getByLabel("Link password").fill(options.password);
  }
};

export const createLink = async (
  screen: Screen,
  browser: Browser,
  input: LinkInput,
  options: LinkOptions = {}
): Promise<string> => {
  await fillLinkForm(screen, input, options);
  const submit = input.kind === "url" ? "Shorten URL" : "Create link";
  await screen
    .getByRole("region", "Create a link")
    .getByRole("button", submit)
    .last()
    .tap();
  await screen.getByRole("button", "Copy your latest link").tap();
  return await browser.evaluate(
    async () => await navigator.clipboard.readText()
  );
};
