import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import {
  AccountSessionProvider,
  useAccountSession,
} from "#/components/account-session.tsx";
import {
  PasswordInput,
  passwordIsLongEnough,
} from "#/components/account/email-forms.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import { attempt } from "#/lib/attempt.ts";
import { confirmEmail, isPasswordRequired, resetPassword } from "#/lib/auth.ts";

const describe = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";

const linkToken = () => globalThis.location.hash.slice(1);

function LinkPage({ children }: { children: ReactNode }) {
  return (
    <AccountSessionProvider>
      <main className="bg-background flex min-h-svh items-center justify-center p-5">
        <div className="bg-card flex w-full max-w-sm flex-col gap-6 rounded-3xl border p-6">
          {children}
        </div>
      </main>
    </AccountSessionProvider>
  );
}

function Heading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground tracking-eyebrow text-xs uppercase">
        Phemera account
      </p>
      <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {description}
      </p>
    </div>
  );
}

function OpenPhemera({ children }: { children: string }) {
  return (
    <Link
      to="/"
      className="bg-primary text-primary-foreground inline-flex h-10 items-center justify-center rounded-full px-5 text-sm font-medium"
    >
      {children}
    </Link>
  );
}

function ErrorMessage({ children }: { children: string | null }) {
  return children ? (
    <p role="alert" className="text-destructive text-sm">
      {children}
    </p>
  ) : null;
}

function useLinkAction() {
  const { refresh } = useAccountSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: (csrfToken: string) => Promise<void>) => {
    setBusy(true);
    setError(null);
    await attempt(
      async () => {
        const session = await refresh();
        await task(session.csrf_token);
      },
      {
        onError: (caught) => setError(describe(caught)),
        onSettled: () => setBusy(false),
      }
    );
  };

  return { busy, error, run };
}

export function ConfirmEmailPage() {
  return (
    <LinkPage>
      <ConfirmEmail />
    </LinkPage>
  );
}

function ConfirmEmail() {
  const token = linkToken();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const { busy, error, run } = useLinkAction();

  if (signedIn !== null) {
    return (
      <>
        <Heading
          title="Email confirmed"
          description={
            signedIn
              ? "You’re signed in. Your address now signs in with your password."
              : "Your address now signs in with your password. Open Phemera and sign in with your email."
          }
        />
        <OpenPhemera>{signedIn ? "Open Phemera" : "Go to sign in"}</OpenPhemera>
      </>
    );
  }

  const confirm = () =>
    void run(async (csrfToken) => {
      try {
        const result = await confirmEmail(
          csrfToken,
          token,
          needsPassword ? password : undefined
        );
        setSignedIn(result.signed_in);
      } catch (error_) {
        if (isPasswordRequired(error_)) {
          setNeedsPassword(true);
          return;
        }
        throw error_;
      }
    });

  const incomplete = token === "";

  return (
    <>
      <Heading
        title="Confirm your email"
        description={
          needsPassword
            ? "This link was opened in a different browser from the one that signed up. Enter the password you chose for this address to confirm it. If you didn’t sign up, ignore the email."
            : "Confirm this address to finish setting up email sign-in for your Phemera account."
        }
      />
      <form
        noValidate
        className="flex flex-col gap-3"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (!incomplete && (!needsPassword || password !== "")) {
            confirm();
          }
        }}
      >
        {needsPassword ? (
          <PasswordInput
            kind="current"
            value={password}
            disabled={busy}
            autoFocus
            onChange={setPassword}
          />
        ) : null}
        <StatefulButton
          type="submit"
          state={busy ? "loading" : "idle"}
          loadingText="Confirming"
          disabled={busy || incomplete || (needsPassword && password === "")}
        >
          Confirm email
        </StatefulButton>
      </form>
      <ErrorMessage>
        {incomplete
          ? "This link is incomplete. Open it again from the email."
          : error}
      </ErrorMessage>
    </>
  );
}

export function ResetPasswordPage() {
  return (
    <LinkPage>
      <ResetPassword />
    </LinkPage>
  );
}

function ResetPassword() {
  const token = linkToken();
  const [password, setPassword] = useState("");
  const ready = token !== "" && passwordIsLongEnough(password);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useLinkAction();

  if (done) {
    return (
      <>
        <Heading
          title="Password changed"
          description="You’re signed in. This account was signed out everywhere else."
        />
        <OpenPhemera>Open Phemera</OpenPhemera>
      </>
    );
  }

  return (
    <>
      <Heading
        title="Choose a new password"
        description="It replaces your old one and signs this account out everywhere else."
      />
      <form
        noValidate
        className="flex flex-col gap-3"
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) {
            return;
          }
          void run(async (csrfToken) => {
            await resetPassword(csrfToken, token, password);
            setDone(true);
          });
        }}
      >
        <PasswordInput
          kind="new"
          label="New password"
          value={password}
          disabled={busy}
          onChange={setPassword}
        />
        <StatefulButton
          type="submit"
          state={busy ? "loading" : "idle"}
          loadingText="Saving"
          disabled={busy || !ready}
        >
          Save password
        </StatefulButton>
      </form>
      <ErrorMessage>
        {token === ""
          ? "This link is incomplete. Open it again from the email."
          : error}
      </ErrorMessage>
    </>
  );
}
