import type { WebApp } from "@e2e-dev/web";
import type { Screen, Secret } from "e2e";

import { linkFromEmail } from "./mailbox.ts";

export const DEVICE_KEYS = ["phemera.device", "phemera.device-ecdh"];

export const openEmailSignIn = async (screen: Screen): Promise<void> => {
  const withEmail = screen.getByRole("button", "Sign in with email");
  if (!(await withEmail.isVisible())) {
    await screen.getByRole("button", "Sign in").tap();
  }
  await withEmail.tap();
};

export const signOut = async (screen: Screen): Promise<void> => {
  await screen.getByRole("button", "Your account").tap();
  await screen.getByRole("button", "Sign out").tap();
  await screen.getByRole("status").filter({ hasText: "Signed out." }).waitFor();
};

export const accountDialog = (screen: Screen) =>
  screen.getByRole("dialog", { visible: true }).last();

export const signInWithEmail = async (
  screen: Screen,
  email: string,
  password: string | Secret
): Promise<void> => {
  await openEmailSignIn(screen);
  await screen.getByRole("textbox", "Email").fill(email);
  await screen.getByLabel("Password").fill(password);
  await screen.getByRole("dialog").getByRole("button", "Sign in").tap();
  await screen.getByRole("status").filter({ hasText: "Signed in." }).waitFor();
};

export const fillSignUp = async (
  screen: Screen,
  account: { name: string; email: string; password: string }
): Promise<void> => {
  await screen.getByRole("button", "Sign in").tap();
  await screen.getByRole("tab", "Create account").tap();
  await screen.getByRole("button", "Sign up with email").tap();
  await screen.getByRole("textbox", "Your name").fill(account.name);
  await screen.getByRole("textbox", "Email").fill(account.email);
  await screen.getByLabel("Password").fill(account.password);
};

export const signUpAndConfirm = async (
  app: WebApp,
  screen: Screen,
  account: { name: string; email: string; password: string }
): Promise<void> => {
  await app.open("/");
  await fillSignUp(screen, account);
  await screen.getByRole("button", "Create account").tap();
  await screen.getByRole("heading", "Check your inbox").waitFor();
  const link = await linkFromEmail(account.email, /^Confirm your email/u);
  await app.open(`${link.pathname}${link.hash}`);
  await screen.getByRole("button", "Confirm email").tap();
  await screen.getByRole("heading", "Email confirmed").waitFor();
};
