import { Eye, EyeOff, Lock, Mail, MailCheck, User } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { Button as ActionButton } from "#/components/motion/button/base.tsx";
import { Input } from "#/components/motion/input.tsx";
import { EASE_OUT, SPRING_LAYOUT } from "#/lib/ease.ts";
import { cn } from "#/lib/utils.ts";

export type EmailFlow = "email-signin" | "email-signup" | "email-forgot";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;
const MAX_EMAIL_LENGTH = 160;
const EMAIL_PATTERN = /^[^@,;\s]+@[^@,;\s]+$/u;
const CHARACTER_CLASSES = [/[a-z]/u, /[A-Z]/u, /\d/u, /[^A-Za-z0-9]/u];

const characterCount = (text: string) => [...text].length;

export const passwordIsLongEnough = (password: string) =>
  characterCount(password) >= MIN_PASSWORD_LENGTH;

export const emailLooksValid = (email: string) =>
  EMAIL_PATTERN.test(email.trim());

const STRENGTH_LABELS = [
  "Too short",
  "Weak",
  "Fair",
  "Good",
  "Strong",
] as const;

const STRENGTH_COLORS = [
  "bg-destructive",
  "bg-destructive",
  "bg-warning",
  "bg-warning",
  "bg-success",
] as const;

const STRENGTH_BARS = [0, 1, 2, 3] as const;

export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  const length = characterCount(password);
  if (length < MIN_PASSWORD_LENGTH) {
    return 0;
  }
  const kinds = CHARACTER_CLASSES.filter((kind) => kind.test(password)).length;
  const score =
    1 + Number(length >= 16) + Number(length >= 20) + Number(kinds >= 3);
  return Math.min(score, 4) as 1 | 2 | 3 | 4;
}

export const emailFlowCopy: Record<
  EmailFlow,
  { title: string; description: string }
> = {
  "email-forgot": {
    title: "Reset your password",
    description: "We’ll email you a link to choose a new one.",
  },
  "email-signin": {
    title: "Sign in with email",
    description: "Use the email and password of your account.",
  },
  "email-signup": {
    title: "Create an account",
    description: "We’ll email you a link to confirm your address.",
  },
};

const submitLabel: Record<EmailFlow, string> = {
  "email-forgot": "Email me a reset link",
  "email-signin": "Sign in",
  "email-signup": "Create account",
};

function StrengthMeter({ password }: { password: string }) {
  const reduce = useReducedMotion();
  const strength = passwordStrength(password);
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, y: -4 };

  return (
    <AnimatePresence initial={false}>
      {password === "" ? null : (
        <motion.div
          initial={hidden}
          animate={{ opacity: 1, y: 0 }}
          exit={hidden}
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className="flex flex-col gap-1.5 px-1"
        >
          <div className="flex gap-1.5" aria-hidden="true">
            {STRENGTH_BARS.map((bar) => (
              <span
                key={bar}
                className="bg-muted-foreground/20 h-1 flex-1 overflow-hidden rounded-full"
              >
                <motion.span
                  initial={false}
                  animate={{ scaleX: bar < strength ? 1 : 0 }}
                  transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                  className={cn(
                    "block size-full origin-left rounded-full",
                    STRENGTH_COLORS[strength]
                  )}
                />
              </span>
            ))}
          </div>
          <p aria-live="polite" className="text-muted-foreground text-xs">
            Password strength: {STRENGTH_LABELS[strength]}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PasswordInput({
  kind,
  label = "Password",
  value,
  error,
  disabled,
  autoFocus,
  onChange,
}: {
  kind: "current" | "new";
  label?: string;
  value: string;
  error?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [touched, setTouched] = useState(false);
  const choosing = kind === "new";
  const tooShort =
    choosing && touched && value !== "" && !passwordIsLongEnough(value);
  const RevealIcon = revealed ? EyeOff : Eye;

  return (
    <div className="flex flex-col gap-2">
      <Input
        label={label}
        type={revealed ? "text" : "password"}
        autoComplete={choosing ? "new-password" : "current-password"}
        placeholder={
          choosing ? `At least ${MIN_PASSWORD_LENGTH} characters` : undefined
        }
        maxLength={MAX_PASSWORD_LENGTH}
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- callers focus it only when it replaces the view the person was using
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        error={
          tooShort
            ? `Use at least ${MIN_PASSWORD_LENGTH} characters.`
            : (error ?? undefined)
        }
        leftIcon={<Lock />}
        rightIcon={
          <button
            type="button"
            disabled={disabled}
            aria-label={revealed ? "Hide password" : "Show password"}
            aria-pressed={revealed}
            className="text-muted-foreground hover:text-foreground focus-visible:text-foreground cursor-pointer transition-colors outline-none"
            onClick={() => setRevealed(!revealed)}
          >
            <RevealIcon />
          </button>
        }
        onChange={onChange}
        onBlur={() => setTouched(true)}
      />
      {choosing && <StrengthMeter password={value} />}
    </div>
  );
}

export function EmailInput({
  value,
  disabled,
  autoComplete = "email",
  onChange,
}: {
  value: string;
  disabled?: boolean;
  autoComplete?: "email" | "username";
  onChange: (value: string) => void;
}) {
  const [touched, setTouched] = useState(false);
  const malformed = touched && value.trim() !== "" && !emailLooksValid(value);

  return (
    <Input
      label="Email"
      type="email"
      inputMode="email"
      autoComplete={autoComplete}
      placeholder="you@example.com"
      maxLength={MAX_EMAIL_LENGTH}
      disabled={disabled}
      value={value}
      error={malformed ? "That doesn’t look like an email address." : undefined}
      leftIcon={<Mail />}
      onChange={onChange}
      onBlur={() => setTouched(true)}
    />
  );
}

export function EmailForm({
  flow,
  email,
  busy,
  onEmailChange,
  onSubmit,
  onForgot,
  onCancel,
}: {
  flow: EmailFlow;
  email: string;
  busy: boolean;
  onEmailChange: (email: string) => void;
  onSubmit: (values: { name: string; password: string }) => void;
  onForgot: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const signingUp = flow === "email-signup";
  const needsPassword = flow !== "email-forgot";
  const passwordReady = signingUp
    ? passwordIsLongEnough(password)
    : password !== "";
  const ready = emailLooksValid(email) && (!needsPassword || passwordReady);

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) {
          onSubmit({ name, password });
        }
      }}
    >
      {signingUp && (
        <Input
          label="Your name"
          autoComplete="name"
          placeholder="Ada Lovelace"
          maxLength={80}
          disabled={busy}
          value={name}
          leftIcon={<User />}
          onChange={setName}
        />
      )}
      <EmailInput
        value={email}
        disabled={busy}
        autoComplete={signingUp ? "email" : "username"}
        onChange={onEmailChange}
      />
      {needsPassword && (
        <PasswordInput
          kind={signingUp ? "new" : "current"}
          value={password}
          disabled={busy}
          onChange={setPassword}
        />
      )}
      {flow === "email-signin" && (
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground cursor-pointer self-end rounded-sm px-1 text-xs underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={onForgot}
        >
          Forgot password?
        </button>
      )}
      <ActionButton type="submit" className="w-full" disabled={busy || !ready}>
        {submitLabel[flow]}
      </ActionButton>
      <ActionButton
        variant="ghost"
        className="w-full"
        disabled={busy}
        onClick={onCancel}
      >
        Back
      </ActionButton>
    </form>
  );
}

export interface SentEmail {
  kind: "confirm" | "reset";
  email: string;
}

const sentCopy: Record<SentEmail["kind"], (email: string) => string> = {
  confirm: (email) =>
    `We sent a link to ${email}. Follow it to confirm your address, then you can sign in.`,
  reset: (email) =>
    `If ${email} has an account, we sent it a link to choose a new password. It works for 15 minutes.`,
};

export function EmailSent({
  sent,
  busy,
  onResend,
  onDone,
}: {
  sent: SentEmail;
  busy: boolean;
  onResend: () => void;
  onDone: () => void;
}) {
  return (
    <div className="flex flex-col gap-3" aria-busy={busy}>
      <div className="bg-primary/5 flex items-start gap-3 rounded-2xl p-4">
        <MailCheck
          aria-hidden="true"
          className="text-primary mt-0.5 size-5 shrink-0"
        />
        <p className="text-sm leading-relaxed">
          {sentCopy[sent.kind](sent.email)}
        </p>
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        Nothing after a few minutes? Check your spam folder, or send it again.
      </p>
      <ActionButton
        variant="secondary"
        className="w-full"
        disabled={busy}
        onClick={onResend}
      >
        Send it again
      </ActionButton>
      <ActionButton
        variant="ghost"
        className="w-full"
        disabled={busy}
        onClick={onDone}
      >
        Back to sign in
      </ActionButton>
    </div>
  );
}
