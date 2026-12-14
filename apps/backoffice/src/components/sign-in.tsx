import { useRouter } from "@tanstack/react-router";
import { KeyRound, Lock, LogOut, Mail } from "lucide-react";
import { useId, useState } from "react";
import type { FormEvent } from "react";

import { Button } from "#/components/motion/button/base.tsx";
import { Input } from "#/components/motion/input.tsx";
import { PhemeraLogo } from "#/components/phemera-logo.tsx";
import { ThemeSwitch } from "#/components/theme-switch.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { forgetAccess } from "#/lib/access.ts";
import type { Access } from "#/lib/access.ts";
import {
  AuthError,
  logout,
  signInWithEmail,
  signInWithPasskey,
} from "#/lib/auth.ts";
import type { PasskeyAuthenticator } from "#/lib/auth.ts";

const messageOf = (error: unknown) => {
  if (error instanceof Error && error.name === "NotAllowedError") {
    return null;
  }
  if (error instanceof AuthError && error.code === "unknown_credential") {
    return "No Phemera account uses this passkey.";
  }
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
};

export function SignIn({ access }: { access: Access }) {
  const signedIn = access.session.user;
  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <ThemeSwitch className="absolute top-4 right-4" />
      <div className="flex items-center gap-2">
        <PhemeraLogo className="h-5 w-auto" />
        <Badge variant="secondary">Backoffice</Badge>
      </div>
      <div className="border-border/70 bg-card/40 flex w-full max-w-sm flex-col gap-5 rounded-3xl border p-6">
        {signedIn ? (
          <NoAccess
            csrfToken={access.session.csrf_token}
            name={signedIn.name}
          />
        ) : (
          <SignInForm csrfToken={access.session.csrf_token} />
        )}
      </div>
    </main>
  );
}

function useEnter() {
  const router = useRouter();
  return async () => {
    forgetAccess();
    await router.invalidate();
    await router.navigate({ to: "/" });
  };
}

function SignInForm({ csrfToken }: { csrfToken: string }) {
  const enter = useEnter();
  const errorId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = async (signIn: () => Promise<unknown>) => {
    setBusy(true);
    setFailure(null);
    try {
      await signIn();
      await enter();
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  };

  const withPasskey = (authenticator: PasskeyAuthenticator) =>
    void run(() => signInWithPasskey(csrfToken, authenticator));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => signInWithEmail(csrfToken, email, password));
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl tracking-tight">Sign in</h1>
        <p className="text-muted-foreground text-sm">
          For Phemera operators. Use the account you have on phemera.link.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Button
          className="w-full"
          disabled={busy}
          onClick={() => withPasskey("app")}
        >
          <KeyRound aria-hidden="true" className="size-4" />
          Sign in with a passkey
        </Button>
        <Button
          className="w-full"
          disabled={busy}
          variant="ghost"
          onClick={() => withPasskey("security_key")}
        >
          Use a security key
        </Button>
      </div>
      <div
        aria-hidden="true"
        className="text-muted-foreground flex items-center gap-3 text-xs"
      >
        <span className="bg-border h-px flex-1" />
        or
        <span className="bg-border h-px flex-1" />
      </div>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Input
          aria-describedby={failure ? errorId : undefined}
          autoComplete="username"
          label="Email"
          leftIcon={<Mail />}
          required
          type="email"
          value={email}
          onChange={setEmail}
        />
        <Input
          aria-describedby={failure ? errorId : undefined}
          autoComplete="current-password"
          label="Password"
          leftIcon={<Lock />}
          required
          type="password"
          value={password}
          onChange={setPassword}
        />
        <Button
          className="w-full"
          disabled={busy}
          type="submit"
          variant="outline"
        >
          Sign in with email
        </Button>
      </form>
      {failure ? (
        <p className="text-destructive text-sm" id={errorId} role="alert">
          {failure}
        </p>
      ) : null}
      <p className="text-muted-foreground text-xs">
        Google and GitHub sign-in work on phemera.link only. An account that
        signs in with them needs a passkey or a password first, added there
        under Sign-in &amp; security.
      </p>
    </>
  );
}

function NoAccess({ csrfToken, name }: { csrfToken: string; name: string }) {
  const enter = useEnter();
  const [busy, setBusy] = useState(false);

  const signOut = async () => {
    setBusy(true);
    await logout(csrfToken).catch(() => null);
    await enter();
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-xl tracking-tight">
          This account can’t open the backoffice
        </h1>
        <p className="text-muted-foreground text-sm">
          You’re signed in as {name}, which isn’t an operator account. Sign out
          to use another one.
        </p>
      </div>
      <Button
        className="w-full"
        disabled={busy}
        variant="outline"
        onClick={() => void signOut()}
      >
        <LogOut aria-hidden="true" className="size-4" />
        Sign out
      </Button>
    </>
  );
}
