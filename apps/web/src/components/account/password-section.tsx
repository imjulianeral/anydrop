import { Mail, MailWarning, Trash2 } from "lucide-react";
import { useState } from "react";

import {
  EmailInput,
  PasswordInput,
  emailLooksValid,
  passwordIsLongEnough,
} from "#/components/account/email-forms.tsx";
import { Button as ActionButton } from "#/components/motion/button/base.tsx";
import { Button } from "#/components/ui/button.tsx";
import { attempt } from "#/lib/attempt.ts";
import { linkedProviders, verifyPassword } from "#/lib/auth.ts";
import type { AccountUser } from "#/lib/auth.ts";

interface PasswordChange {
  password: string;
  email?: string;
}

function PasswordForm({
  user,
  busy,
  onSave,
  onClose,
}: {
  user: AccountUser;
  busy: boolean;
  onSave: (change: PasswordChange) => Promise<boolean>;
  onClose: () => void;
}) {
  const verifiedEmails = linkedProviders(user).flatMap((provider) => {
    const address = user[provider]?.email;
    return address ? [address] : [];
  });
  const [email, setEmail] = useState(verifiedEmails[0] ?? user.email ?? "");
  const [password, setPassword] = useState("");
  const adding = user.password === null;
  const address = email.trim();
  const ready =
    passwordIsLongEnough(password) && (!adding || emailLooksValid(address));
  const needsConfirmation = !verifiedEmails.some(
    (verified) => verified.toLowerCase() === address.toLowerCase()
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      aria-busy={busy}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!ready) {
          return;
        }
        const change = adding ? { email: address, password } : { password };
        if (await onSave(change)) {
          onClose();
        }
      }}
    >
      {adding && (
        <EmailInput
          value={email}
          disabled={busy}
          autoComplete="username"
          onChange={setEmail}
        />
      )}
      {adding && needsConfirmation && (
        <p className="text-muted-foreground px-1 text-xs">
          We’ll email a link to confirm this address before it can sign in.
        </p>
      )}
      <PasswordInput
        kind="new"
        label={adding ? "Password" : "New password"}
        value={password}
        disabled={busy}
        onChange={setPassword}
      />
      {!adding && (
        <p className="text-muted-foreground px-1 text-xs">
          Changing it signs this account out on your other browsers.
        </p>
      )}
      <div className="flex gap-2">
        <ActionButton
          variant="ghost"
          className="flex-1"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </ActionButton>
        <ActionButton
          type="submit"
          className="flex-1"
          disabled={busy || !ready}
        >
          {adding ? "Add password" : "Save password"}
        </ActionButton>
      </div>
    </form>
  );
}

function PasswordRow({
  password,
  busy,
  removeBlockedHint,
  onChange,
  onRemove,
  onResend,
}: {
  password: NonNullable<AccountUser["password"]>;
  busy: boolean;
  removeBlockedHint: string | undefined;
  onChange: () => void;
  onRemove: () => void;
  onResend: () => void;
}) {
  const Icon = password.confirmed ? Mail : MailWarning;

  return (
    <div className="bg-muted/40 flex items-center gap-3 rounded-2xl py-2 pr-1 pl-3">
      <Icon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{password.email}</p>
        <p className="text-muted-foreground truncate text-xs">
          {password.confirmed
            ? "Signs in with a password"
            : "Follow the link we emailed to confirm it"}
        </p>
      </div>
      {password.confirmed ? (
        <Button variant="ghost" size="sm" disabled={busy} onClick={onChange}>
          Change
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled={busy} onClick={onResend}>
          Resend
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={busy || removeBlockedHint !== undefined}
        title={removeBlockedHint}
        aria-label="Remove password"
        onClick={onRemove}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

export function PasswordSection({
  user,
  busy,
  isLastMethod,
  lastMethodHint,
  onSave,
  onRemove,
  onResend,
}: {
  user: AccountUser;
  busy: boolean;
  isLastMethod: boolean;
  lastMethodHint: string;
  onSave: (change: PasswordChange) => Promise<boolean>;
  onRemove: () => void;
  onResend: (email: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const current = user.password;

  if (editing) {
    return (
      <PasswordForm
        user={user}
        busy={busy}
        onSave={onSave}
        onClose={() => setEditing(false)}
      />
    );
  }

  if (current) {
    const removeBlocked = current.confirmed && isLastMethod;
    return (
      <PasswordRow
        password={current}
        busy={busy}
        removeBlockedHint={removeBlocked ? lastMethodHint : undefined}
        onChange={() => setEditing(true)}
        onRemove={onRemove}
        onResend={() => onResend(current.email)}
      />
    );
  }

  return (
    <>
      <p className="text-muted-foreground text-sm">
        Sign in with an email address and a password as well.
      </p>
      <ActionButton
        variant="secondary"
        className="w-full"
        disabled={busy}
        onClick={() => setEditing(true)}
      >
        <Mail aria-hidden="true" className="size-4" />
        Add a password
      </ActionButton>
    </>
  );
}

const describe = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";

export function PasswordCheck({
  csrfToken,
  onDone,
}: {
  csrfToken: string;
  onDone: (confirmed: boolean) => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      aria-busy={busy}
      onSubmit={async (event) => {
        event.preventDefault();
        if (password === "") {
          return;
        }
        setBusy(true);
        setError(null);
        await attempt(
          async () => {
            await verifyPassword(csrfToken, password);
            onDone(true);
          },
          {
            onError: (caught) => setError(describe(caught)),
            onSettled: () => setBusy(false),
          }
        );
      }}
    >
      <PasswordInput
        kind="current"
        value={password}
        error={error}
        disabled={busy}
        autoFocus
        onChange={(next) => {
          setPassword(next);
          setError(null);
        }}
      />
      <ActionButton
        type="submit"
        className="w-full"
        disabled={busy || password === ""}
      >
        Continue
      </ActionButton>
      <ActionButton
        variant="ghost"
        className="w-full"
        disabled={busy}
        onClick={() => onDone(false)}
      >
        Cancel
      </ActionButton>
    </form>
  );
}
