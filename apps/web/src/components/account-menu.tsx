import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  CreditCard,
  Fingerprint,
  LogOut,
  Mail,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AccountAvatar } from "#/components/account-avatar.tsx";
import { useAccountSession } from "#/components/account-session.tsx";
import type { GuestTab } from "#/components/account-session.tsx";
import {
  EmailForm,
  EmailSent,
  emailFlowCopy,
} from "#/components/account/email-forms.tsx";
import type {
  EmailFlow,
  SentEmail,
} from "#/components/account/email-forms.tsx";
import { InlineRename } from "#/components/account/inline-rename.tsx";
import {
  PasskeyChooser,
  passkeyFlowCopy,
} from "#/components/account/passkey-chooser.tsx";
import type { PasskeyFlow } from "#/components/account/passkey-chooser.tsx";
import { PasswordCheck } from "#/components/account/password-section.tsx";
import { PlanPanel } from "#/components/account/plan-panel.tsx";
import { ProviderIcon } from "#/components/account/provider-icon.tsx";
import { SecurityPanel } from "#/components/account/security-panel.tsx";
import { Button as ActionButton } from "#/components/motion/button/base.tsx";
import { MorphingModal } from "#/components/motion/morphing-modal.tsx";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "#/components/motion/tabs.tsx";
import { CircleUser } from "#/components/rune-icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogHeader,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { attempt } from "#/lib/attempt.ts";
import {
  OAUTH_LABELS,
  accountPicture,
  addPasskey,
  deleteAccount,
  enabledProviders,
  isAccountNotFound,
  isReauthRequired,
  linkedProviders,
  logout,
  reauthenticateWithPasskey,
  removePasskey,
  removePassword,
  renamePasskey,
  requestPasswordReset,
  resendConfirmation,
  setPassword,
  signalAccount,
  signInWithEmail,
  signInWithPasskey,
  signUpWithEmail,
  signUpWithPasskey,
  startOAuth,
  unlinkOAuth,
  updateProfile,
} from "#/lib/auth.ts";
import type {
  AccountSession,
  AccountUser,
  OAuthProvider,
  PasskeyAuthenticator,
} from "#/lib/auth.ts";
import { bestEffort } from "#/lib/best-effort.ts";
import { PLAN_LABELS, takeBillingReturn } from "#/lib/billing.ts";
import type { BillingReturn } from "#/lib/billing.ts";
import { takePlanChoice, takePlanChoiceFromUrl } from "#/lib/plans.ts";
import type { PlanChoice } from "#/lib/plans.ts";

type View = "home" | "security" | "plan" | PasskeyFlow | EmailFlow;

const RESUME_KEY = "phemera:account-view";

const resumableViews = new Set<View>(["security", "add"]);

function rememberView(view: View) {
  bestEffort(() => sessionStorage.setItem(RESUME_KEY, view));
}

function takeRememberedView(): View | null {
  try {
    const view = sessionStorage.getItem(RESUME_KEY) as View | null;
    sessionStorage.removeItem(RESUME_KEY);
    return view && resumableViews.has(view) ? view : null;
  } catch {
    return null;
  }
}

const BILLING_RETURN_NOTICES: Record<BillingReturn, string | null> = {
  canceled: "Checkout was canceled. Your plan hasn’t changed.",
  portal: null,
  success: "Thanks! Your plan is active as soon as Creem confirms the payment.",
};

function reopenAfterRedirect(current: AccountSession) {
  const resumeView = takeRememberedView();
  const billingReturn = takeBillingReturn();
  if (current.user && billingReturn) {
    return {
      awaitingPlan: billingReturn === "success",
      error: null,
      notice: BILLING_RETURN_NOTICES[billingReturn],
      view: "plan" as View,
    };
  }
  if (current.error || current.notice) {
    return {
      awaitingPlan: false,
      error: current.error,
      notice: current.notice,
      view: current.user && resumeView ? resumeView : ("home" as View),
    };
  }
  return null;
}

const describeError = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";

function GuestOptions({
  mode,
  session,
  busy,
  passkeysSupported,
  onProvider,
  onPasskey,
  onEmail,
}: {
  mode: GuestTab;
  session: AccountSession | null;
  busy: boolean;
  passkeysSupported: boolean;
  onProvider: (provider: OAuthProvider) => void;
  onPasskey: () => void;
  onEmail: () => void;
}) {
  const signingIn = mode === "signin";
  const providers = enabledProviders(session);
  return (
    <>
      {providers.map((provider, index) => (
        <ActionButton
          key={provider}
          variant={index === 0 ? "primary" : "outline"}
          className="w-full"
          disabled={busy}
          onClick={() => onProvider(provider)}
        >
          <ProviderIcon provider={provider} />
          {`${signingIn ? "Sign in" : "Sign up"} with ${OAUTH_LABELS[provider]}`}
        </ActionButton>
      ))}
      {session && providers.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Google and GitHub sign-in are currently unavailable.
        </p>
      ) : null}
      <ActionButton
        variant="outline"
        className="w-full"
        disabled={busy || !passkeysSupported}
        onClick={onPasskey}
      >
        {signingIn ? (
          <Fingerprint aria-hidden="true" className="size-4" />
        ) : (
          <UserPlus aria-hidden="true" className="size-4" />
        )}
        {signingIn ? "Sign in with a passkey" : "Create with a passkey"}
      </ActionButton>
      {!passkeysSupported && (
        <p className="text-muted-foreground text-sm">
          This browser does not support passkeys. Try a supported browser over
          HTTPS.
        </p>
      )}
      <ActionButton
        variant="outline"
        className="w-full"
        disabled={busy}
        onClick={onEmail}
      >
        <Mail aria-hidden="true" className="size-4" />
        {signingIn ? "Sign in with email" : "Sign up with email"}
      </ActionButton>
      {signingIn ? null : (
        <p className="text-muted-foreground text-xs leading-relaxed">
          Your account keeps your name and how you sign in. The{" "}
          <Link className="text-foreground underline" to="/privacy">
            privacy notice
          </Link>{" "}
          explains what we collect and your rights. By creating an account you
          agree to the{" "}
          <Link className="text-foreground underline" to="/terms">
            terms of service
          </Link>
          .
        </p>
      )}
    </>
  );
}

function isPasskeyFlow(view: View): view is PasskeyFlow {
  return view === "signin" || view === "signup" || view === "add";
}

function isEmailFlow(view: View): view is EmailFlow {
  return (
    view === "email-signin" ||
    view === "email-signup" ||
    view === "email-forgot"
  );
}

type Screen =
  | { kind: "check-password"; csrfToken: string }
  | { kind: "sent"; sent: SentEmail }
  | { kind: "email"; flow: EmailFlow }
  | { kind: "passkey"; flow: PasskeyFlow }
  | { kind: "security"; user: AccountUser }
  | { kind: "plan" }
  | { kind: "home"; user: AccountUser }
  | { kind: "guest" };

function screenFor(state: {
  view: View;
  user: AccountUser | null | undefined;
  sent: SentEmail | null;
  passwordCheckToken: string | null;
}): Screen {
  const { view, user, sent, passwordCheckToken } = state;
  if (passwordCheckToken !== null) {
    return { csrfToken: passwordCheckToken, kind: "check-password" };
  }
  if (sent) {
    return { kind: "sent", sent };
  }
  if (isEmailFlow(view)) {
    return { flow: view, kind: "email" };
  }
  if (isPasskeyFlow(view)) {
    return { flow: view, kind: "passkey" };
  }
  if (!user) {
    return { kind: "guest" };
  }
  if (view === "security") {
    return { kind: "security", user };
  }
  return view === "plan" ? { kind: "plan" } : { kind: "home", user };
}

const GUEST_COPY: Record<GuestTab, { title: string; description: string }> = {
  signin: {
    title: "Welcome back",
    description: "Sign in with Google, GitHub, a passkey or your email.",
  },
  signup: {
    title: "Create your Phemera account",
    description: "Use Google, GitHub, a passkey, or an email and a password.",
  },
};

function screenCopy(screen: Screen, guestTab: GuestTab) {
  switch (screen.kind) {
    case "check-password": {
      return {
        title: "Confirm it’s you",
        description: "Enter your password to continue.",
      };
    }
    case "sent": {
      return {
        title: "Check your inbox",
        description: "One more step, in your email.",
      };
    }
    case "email": {
      return emailFlowCopy[screen.flow];
    }
    case "passkey": {
      return passkeyFlowCopy[screen.flow];
    }
    case "security": {
      return {
        title: "Sign-in & security",
        description: "Passkeys, your password and accounts you sign in with.",
      };
    }
    case "plan": {
      return {
        title: "Plan & billing",
        description: "What your plan includes, and the others to choose from.",
      };
    }
    case "home": {
      return {
        title: "Your profile",
        description: "Your account, at a glance.",
      };
    }
    default: {
      return GUEST_COPY[guestTab];
    }
  }
}

function signInSummary(user: AccountUser) {
  const count = user.passkeys.length;
  const methods: string[] = [];
  if (count > 0) {
    methods.push(`${count} ${count === 1 ? "passkey" : "passkeys"}`);
  }
  for (const provider of linkedProviders(user)) {
    methods.push(OAUTH_LABELS[provider]);
  }
  if (user.password?.confirmed) {
    methods.push("Password");
  }
  return methods.join(" · ");
}

function AccountHome({
  user,
  busy,
  passkeysSupported,
  onRename,
  onAddPasskey,
  onOpenSecurity,
  onOpenPlan,
  onSignOut,
}: {
  user: AccountUser;
  busy: boolean;
  passkeysSupported: boolean;
  onRename: (name: string) => Promise<boolean>;
  onAddPasskey: () => void;
  onOpenSecurity: () => void;
  onOpenPlan: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="flex flex-col gap-5" aria-busy={busy}>
      <div className="flex items-center gap-4 py-2">
        <AccountAvatar className="size-12" picture={accountPicture(user)} />
        <div className="min-w-0 flex-1">
          <InlineRename
            value={user.name}
            label="your name"
            busy={busy}
            onSave={onRename}
          >
            <p className="truncate font-medium">{user.name}</p>
            <p className="text-muted-foreground truncate text-sm">
              {user.email ?? "Passkey account"}
            </p>
          </InlineRename>
        </div>
      </div>
      {user.passkeys.length === 0 && passkeysSupported && (
        <div className="bg-primary/5 flex flex-col gap-3 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <Fingerprint
              aria-hidden="true"
              className="text-primary mt-0.5 size-5 shrink-0"
            />
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">Create a passkey</p>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Sign in faster with your fingerprint, face or screen lock.
                Nothing to remember or type.
              </p>
            </div>
          </div>
          <ActionButton
            className="w-full"
            disabled={busy}
            onClick={onAddPasskey}
          >
            Create a passkey
          </ActionButton>
        </div>
      )}
      <ActionButton
        variant="secondary"
        className="h-auto w-full justify-between py-2.5"
        onClick={onOpenSecurity}
      >
        <ShieldCheck aria-hidden="true" className="size-4" />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left">
          <span>Sign-in & security</span>
          <span className="text-muted-foreground text-xs font-normal">
            {signInSummary(user)}
          </span>
        </span>
        <ArrowRight aria-hidden="true" className="size-4" />
      </ActionButton>
      <ActionButton
        variant="secondary"
        className="h-auto w-full justify-between py-2.5"
        onClick={onOpenPlan}
      >
        <CreditCard aria-hidden="true" className="size-4" />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left">
          <span>Plan & billing</span>
          <span className="text-muted-foreground text-xs font-normal">
            {user.team && user.team.role !== "owner"
              ? `Through ${user.team.name}`
              : PLAN_LABELS[user.plan]}
          </span>
        </span>
        <ArrowRight aria-hidden="true" className="size-4" />
      </ActionButton>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Your transfer history stays with this browser. Signing in does not
        restore another device’s history.
      </p>
      <ActionButton
        variant="ghost"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive w-full"
        disabled={busy}
        onClick={onSignOut}
      >
        <LogOut aria-hidden="true" className="size-4" />
        Sign out
      </ActionButton>
    </div>
  );
}

function TriggerIcon({ user }: { user: AccountUser | null | undefined }) {
  if (!user) {
    return <CircleUser className="size-5" />;
  }
  return <AccountAvatar picture={accountPicture(user)} />;
}

function AccountMessages({
  error,
  notice,
}: {
  error: string | null;
  notice: string | null;
}) {
  return (
    <>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      {notice ? (
        <output aria-live="polite" className="text-muted-foreground text-sm">
          {notice}
        </output>
      ) : null}
    </>
  );
}

export function AccountMenu() {
  const { session, unavailable, refresh, registerAccountMenu } =
    useAccountSession();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("home");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [signupName, setSignupName] = useState("");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<SentEmail | null>(null);
  const passwordCheck = useRef<((confirmed: boolean) => void) | null>(null);
  const [passwordCheckToken, setPasswordCheckToken] = useState<string | null>(
    null
  );
  const [guestTab, setGuestTab] = useState<GuestTab>("signin");
  const [awaitingPlan, setAwaitingPlan] = useState(false);
  const [planChoice, setPlanChoice] = useState<PlanChoice | null>(null);
  const passkeysSupported = browserSupportsWebAuthn();
  const user = session?.user;
  const screen = screenFor({ passwordCheckToken, sent, user, view });
  const { title, description } = screenCopy(screen, guestTab);

  useEffect(
    () =>
      registerAccountMenu({
        open: (tab) => {
          setErrorMessage(null);
          setNotice(null);
          setView("home");
          if (tab) {
            setGuestTab(tab);
          }
          setOpen(true);
        },
        loaded: (current) => {
          if (current.user) {
            signalAccount(current.rp_id, current.user);
          }
          if (current.error_code === "account_not_found") {
            setGuestTab("signup");
          }
          const arriving = takePlanChoiceFromUrl();
          const choice = current.user ? takePlanChoice() : null;
          if (choice) {
            setPlanChoice(choice);
            setView("plan");
            setOpen(true);
            return;
          }
          if (arriving) {
            setGuestTab("signup");
            setNotice(
              `Create an account or sign in to choose ${PLAN_LABELS[arriving.plan]}.`
            );
            setOpen(true);
            return;
          }
          const reopen = reopenAfterRedirect(current);
          if (reopen) {
            setErrorMessage(reopen.error);
            setNotice(reopen.notice);
            setAwaitingPlan(reopen.awaitingPlan);
            setView(reopen.view);
            setOpen(true);
          }
        },
      }),
    [registerAccountMenu]
  );

  const shownError =
    errorMessage ??
    (unavailable
      ? "Account service is unavailable. Guest sharing is still available."
      : null);

  const go = (next: View) => {
    setErrorMessage(null);
    setNotice(null);
    setSent(null);
    setView(next);
  };

  const askPassword = (csrfToken: string) =>
    new Promise<boolean>((resolve) => {
      passwordCheck.current = resolve;
      setPasswordCheckToken(csrfToken);
    });

  const finishPasswordCheck = (confirmed: boolean) => {
    passwordCheck.current?.(confirmed);
    passwordCheck.current = null;
    setPasswordCheckToken(null);
  };

  const run = async (
    action: (current: AccountSession) => Promise<string | null>,
    nextView?: View
  ) => {
    setBusy(true);
    setErrorMessage(null);
    setNotice(null);
    await attempt(
      async () => {
        const before = await refresh();
        const message = await action(before);
        if (message === null) {
          return;
        }
        const updated = await refresh();
        if (updated.user) {
          signalAccount(updated.rp_id, updated.user);
        }
        setNotice(message);
        const choice = !before.user && updated.user ? takePlanChoice() : null;
        if (choice) {
          setPlanChoice(choice);
          setView("plan");
        } else if (nextView) {
          setView(nextView);
        }
      },
      {
        onError: (error) => setErrorMessage(describeError(error)),
        onSettled: () => setBusy(false),
      }
    );
  };

  const sensitive = async (
    current: AccountSession,
    change: (csrfToken: string) => Promise<unknown>,
    resumeView: View
  ): Promise<boolean> => {
    try {
      await change(current.csrf_token);
      return true;
    } catch (error) {
      if (!(isReauthRequired(error) && current.user)) {
        throw error;
      }
    }
    if (current.user?.passkeys.length) {
      await reauthenticateWithPasskey(current.csrf_token);
      await change(current.csrf_token);
      return true;
    }
    if (current.user?.password?.confirmed) {
      if (!(await askPassword(current.csrf_token))) {
        return false;
      }
      await change(current.csrf_token);
      return true;
    }
    rememberView(resumeView);
    const [provider = "google"] = current.user
      ? linkedProviders(current.user)
      : [];
    await startOAuth(current.csrf_token, provider, "reauth");
    return false;
  };

  const choosePasskey = (
    flow: PasskeyFlow,
    authenticator: PasskeyAuthenticator
  ) =>
    run(
      async (current) => {
        if (flow === "signup") {
          await signUpWithPasskey(
            current.csrf_token,
            signupName.trim(),
            authenticator
          );
          setSignupName("");
          return "Account created. Welcome to Phemera!";
        }
        if (flow === "signin") {
          try {
            await signInWithPasskey(
              current.csrf_token,
              authenticator,
              current.rp_id
            );
          } catch (error) {
            if (isAccountNotFound(error)) {
              setGuestTab("signup");
              setView("home");
            }
            throw error;
          }
          return "Signed in with your passkey.";
        }
        const done = await sensitive(
          current,
          (csrf) => addPasskey(csrf, authenticator),
          "add"
        );
        return done
          ? "Passkey added. You can use it the next time you sign in."
          : null;
      },
      flow === "add" ? "security" : "home"
    );

  const submitEmail = (
    flow: EmailFlow,
    values: { name: string; password: string }
  ) =>
    run(async (current) => {
      const address = email.trim();
      if (flow === "email-signup") {
        await signUpWithEmail(current.csrf_token, {
          email: address,
          name: values.name.trim(),
          password: values.password,
        });
        setSent({ email: address, kind: "confirm" });
        return null;
      }
      if (flow === "email-forgot") {
        await requestPasswordReset(current.csrf_token, address);
        setSent({ email: address, kind: "reset" });
        return null;
      }
      const result = await signInWithEmail(
        current.csrf_token,
        address,
        values.password
      );
      if (result === "unconfirmed") {
        setSent({ email: address, kind: "confirm" });
        return null;
      }
      return "Signed in.";
    }, "home");

  const resend = (link: SentEmail) =>
    run(async (current) => {
      await (link.kind === "confirm"
        ? resendConfirmation(current.csrf_token, link.email)
        : requestPasswordReset(current.csrf_token, link.email));
      return `We sent another link to ${link.email}.`;
    });

  const savePassword = async (change: { password: string; email?: string }) => {
    let saved = false;
    await run(async (current) => {
      let status = "updated";
      const done = await sensitive(
        current,
        async (csrf) => {
          ({ status } = await setPassword(csrf, change));
        },
        "security"
      );
      if (!done) {
        return null;
      }
      saved = true;
      if (status === "confirmation_sent") {
        return `We sent a link to ${change.email}. Follow it to finish adding your password.`;
      }
      return change.email
        ? "Password added. You can sign in with it from now on."
        : "Password changed. Your other browsers were signed out.";
    });
    return saved;
  };

  const renameWith =
    (change: (csrf: string, name: string) => Promise<unknown>) =>
    async (name: string) => {
      let saved = false;
      await run(async (current) => {
        await change(current.csrf_token, name);
        saved = true;
        return "Saved.";
      });
      return saved;
    };

  const triggerLabel = user ? "Your account" : "Sign in";
  const modalViewId = `${user ? "user" : "guest"}-${screen.kind}-${view}`;
  const hasBackButton = screen.kind === "security" || screen.kind === "plan";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          go("home");
        } else {
          finishPasswordCheck(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={triggerLabel}
            // oxlint-disable-next-line shadcn/no-restyle -- The trigger is the round avatar, so it draws its own shape and focus ring.
            className="focus-visible:ring-ring focus-visible:ring-offset-background flex size-full cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          />
        }
      >
        <TriggerIcon user={user} />
      </DialogTrigger>
      <DialogPortal keepMounted>
        <MorphingModal
          viewId={open ? modalViewId : null}
          onClose={() => setOpen(false)}
          placement="bottom"
          className="max-h-full"
        >
          <DialogPrimitive.Popup className="-m-5 flex max-h-[min(36rem,calc(100dvh-var(--app-dock-space)-2rem))] flex-col gap-5 overflow-y-auto p-6 outline-none">
            <div className="flex items-start gap-3">
              {hasBackButton && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Back"
                  onClick={() => go("home")}
                >
                  <ArrowLeft />
                </Button>
              )}
              <div className="min-w-0 flex-1">
                <DialogHeader>
                  <DialogTitle>{title}</DialogTitle>
                  <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
              </div>
              <DialogClose
                render={<Button variant="ghost" size="icon" />}
                aria-label="Close account"
              >
                <X />
              </DialogClose>
            </div>

            {screen.kind === "check-password" && (
              <PasswordCheck
                csrfToken={screen.csrfToken}
                onDone={finishPasswordCheck}
              />
            )}

            {screen.kind === "sent" && (
              <EmailSent
                sent={screen.sent}
                busy={busy}
                onResend={() => resend(screen.sent)}
                onDone={() => go("home")}
              />
            )}

            {screen.kind === "email" && (
              <EmailForm
                flow={screen.flow}
                email={email}
                busy={busy}
                onEmailChange={setEmail}
                onSubmit={(values) => submitEmail(screen.flow, values)}
                onForgot={() => go("email-forgot")}
                onCancel={() =>
                  go(screen.flow === "email-forgot" ? "email-signin" : "home")
                }
              />
            )}

            {screen.kind === "passkey" && (
              <PasskeyChooser
                flow={screen.flow}
                name={signupName}
                busy={busy}
                onNameChange={setSignupName}
                onCancel={() => go(screen.flow === "add" ? "security" : "home")}
                onChoose={(authenticator) =>
                  choosePasskey(screen.flow, authenticator)
                }
              />
            )}

            {screen.kind === "security" && (
              <SecurityPanel
                user={screen.user}
                enabledProviders={enabledProviders(session)}
                busy={busy}
                onAddPasskey={() => go("add")}
                onRenamePasskey={(id, name) =>
                  renameWith((csrf, value) => renamePasskey(csrf, id, value))(
                    name
                  )
                }
                onRemovePasskey={(passkey) =>
                  run(async (current) =>
                    (await sensitive(
                      current,
                      (csrf) => removePasskey(csrf, passkey.id),
                      "security"
                    ))
                      ? `Removed “${passkey.name}”.`
                      : null
                  )
                }
                onConnect={(provider) =>
                  run(async (current) => {
                    await sensitive(
                      current,
                      (csrf) => startOAuth(csrf, provider, "link"),
                      "security"
                    );
                    return null;
                  })
                }
                onDisconnect={(provider) =>
                  run(async (current) =>
                    (await sensitive(
                      current,
                      (csrf) => unlinkOAuth(csrf, provider),
                      "security"
                    ))
                      ? `${OAUTH_LABELS[provider]} account disconnected.`
                      : null
                  )
                }
                onSavePassword={savePassword}
                onRemovePassword={() =>
                  run(async (current) =>
                    (await sensitive(current, removePassword, "security"))
                      ? "Password removed."
                      : null
                  )
                }
                onResendConfirmation={(address) =>
                  run(async (current) => {
                    await resendConfirmation(current.csrf_token, address);
                    return `We sent another link to ${address}.`;
                  })
                }
                onDeleteAccount={() =>
                  run(async (current) => {
                    const done = await sensitive(
                      current,
                      deleteAccount,
                      "security"
                    );
                    if (done && current.user) {
                      await signalAccount(current.rp_id, {
                        ...current.user,
                        passkeys: [],
                      });
                    }
                    return done ? "Your account was deleted." : null;
                  }, "home")
                }
              />
            )}

            {screen.kind === "plan" && (
              <PlanPanel
                awaitingActivation={awaitingPlan}
                picked={planChoice}
              />
            )}

            {screen.kind === "home" && (
              <AccountHome
                user={screen.user}
                busy={busy}
                passkeysSupported={passkeysSupported}
                onRename={renameWith(updateProfile)}
                onAddPasskey={() => go("add")}
                onOpenSecurity={() => go("security")}
                onOpenPlan={() => {
                  setAwaitingPlan(false);
                  setPlanChoice(null);
                  go("plan");
                }}
                onSignOut={() =>
                  run(async (current) => {
                    await logout(current.csrf_token);
                    return "Signed out. You can keep sharing as a guest.";
                  })
                }
              />
            )}

            {screen.kind === "guest" && (
              <Tabs
                variant="underline"
                value={guestTab}
                onValueChange={(tab) => {
                  setErrorMessage(null);
                  setNotice(null);
                  setGuestTab(tab === "signup" ? "signup" : "signin");
                }}
                className="flex flex-col"
              >
                <TabsList className="flex w-full">
                  <TabsTrigger value="signin" className="flex-1 justify-center">
                    Sign in
                  </TabsTrigger>
                  <TabsTrigger value="signup" className="flex-1 justify-center">
                    Create account
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="signin" className="flex flex-col gap-3">
                  <GuestOptions
                    mode="signin"
                    session={session}
                    busy={busy}
                    passkeysSupported={passkeysSupported}
                    onProvider={(provider) =>
                      run(async (current) => {
                        await startOAuth(
                          current.csrf_token,
                          provider,
                          "sign_in"
                        );
                        return null;
                      })
                    }
                    onPasskey={() => go("signin")}
                    onEmail={() => go("email-signin")}
                  />
                </TabsContent>
                <TabsContent value="signup" className="flex flex-col gap-3">
                  <GuestOptions
                    mode="signup"
                    session={session}
                    busy={busy}
                    passkeysSupported={passkeysSupported}
                    onProvider={(provider) =>
                      run(async (current) => {
                        await startOAuth(
                          current.csrf_token,
                          provider,
                          "sign_up"
                        );
                        return null;
                      })
                    }
                    onPasskey={() => go("signup")}
                    onEmail={() => go("email-signup")}
                  />
                </TabsContent>
                <DialogClose
                  render={
                    <ActionButton variant="ghost" className="mt-3 w-full" />
                  }
                >
                  Continue as a guest
                </DialogClose>
              </Tabs>
            )}

            <AccountMessages error={shownError} notice={notice} />
          </DialogPrimitive.Popup>
        </MorphingModal>
      </DialogPortal>
    </Dialog>
  );
}
