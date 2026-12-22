import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { AccountUser } from "#/lib/auth.ts";

import {
  EmailForm,
  EmailSent,
  passwordIsLongEnough,
  passwordStrength,
} from "./email-forms.tsx";
import type { EmailFlow } from "./email-forms.tsx";
import { PasswordSection } from "./password-section.tsx";

const noop = () => null;

const renderForm = (flow: EmailFlow, email = "ada@example.com") =>
  renderToStaticMarkup(
    <EmailForm
      flow={flow}
      email={email}
      busy={false}
      onEmailChange={noop}
      onSubmit={noop}
      onForgot={noop}
      onCancel={noop}
    />
  );

const user: AccountUser = {
  id: "user",
  name: "Ada",
  email: "ada@example.com",
  webauthn_id: "dXNlcg",
  google: null,
  github: null,
  password: null,
  passkeys: [],
  reauth_until: "2026-10-10T00:10:00Z",
  plan: "free",
  effective_plan: "free",
  team: null,
};

const renderSection = (
  password: AccountUser["password"],
  isLastMethod: boolean
) =>
  renderToStaticMarkup(
    <PasswordSection
      user={{ ...user, password }}
      busy={false}
      isLastMethod={isLastMethod}
      lastMethodHint="Add another way to sign in before removing this one."
      onSave={() => Promise.resolve(true)}
      onRemove={noop}
      onResend={noop}
    />
  );

describe("email forms", () => {
  it("sign-in asks for the current password and offers a reset", () => {
    const markup = renderForm("email-signin");

    expect(markup).toContain('aria-label="Show password"');
    expect(markup).toContain('autoComplete="current-password"');
    expect(markup).toContain("Forgot password?");
    expect(markup).not.toContain("Your name");
  });

  it("sign-up asks for a name and a new password, and waits for a long enough one", () => {
    const markup = renderForm("email-signup");

    expect(markup).toContain("Your name");
    expect(markup).toContain('autoComplete="new-password"');
    expect(markup).toContain('placeholder="At least 12 characters"');
    expect(markup).not.toContain("Forgot password?");
    expect(markup).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/u);
  });

  it("a reset request needs only the address", () => {
    const markup = renderForm("email-forgot");

    expect(markup).not.toContain('type="password"');
    expect(markup).toContain("Email me a reset link");
    expect(markup).not.toMatch(/<button[^>]*type="submit"[^>]*disabled=""/u);
    expect(renderForm("email-forgot", "not-an-address")).toMatch(
      /<button[^>]*type="submit"[^>]*disabled=""/u
    );
  });

  it("scores a new password by length first, never rescuing a short one", () => {
    expect(
      [
        "Sh0rt!",
        "elevenchar!",
        "twelve chars",
        "Twelve chars 1",
        "correct horse battery",
        "Correct horse battery 9",
      ].map(passwordStrength)
    ).toStrictEqual([0, 0, 1, 2, 3, 4]);
  });

  it("counts characters, not bytes, toward the minimum length", () => {
    expect(passwordIsLongEnough("elevenchars")).toBeFalsy();
    expect(passwordIsLongEnough("twelve chars")).toBeTruthy();
    expect(passwordIsLongEnough("🔑🔑🔑🔑🔑🔑")).toBeFalsy();
  });

  it("says where the link went without confirming the address has an account", () => {
    const markup = renderToStaticMarkup(
      <EmailSent
        sent={{ email: "ada@example.com", kind: "reset" }}
        busy={false}
        onResend={noop}
        onDone={noop}
      />
    );

    expect(markup).toContain("If ada@example.com has an account");
  });
});

describe("password section", () => {
  it("offers to add a password to an account without one", () => {
    expect(renderSection(null, false)).toContain("Add a password");
  });

  it("lets a confirmed password be changed, but not removed as the last way in", () => {
    const confirmed = { confirmed: true, email: "ada@example.com" };

    expect(renderSection(confirmed, false)).toContain("Change");
    expect(renderSection(confirmed, false)).not.toMatch(
      /<button[^>]*disabled=""[^>]*aria-label="Remove password"/u
    );
    expect(renderSection(confirmed, true)).toMatch(
      /<button[^>]*disabled=""[^>]*aria-label="Remove password"/u
    );
  });

  it("an unconfirmed address can be resent or removed, even as the only one", () => {
    const markup = renderSection(
      { confirmed: false, email: "ada@example.com" },
      true
    );

    expect(markup).toContain("Resend");
    expect(markup).toContain("Follow the link we emailed");
    expect(markup).not.toMatch(
      /<button[^>]*disabled=""[^>]*aria-label="Remove password"/u
    );
  });
});
