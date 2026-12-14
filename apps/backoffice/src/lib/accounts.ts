import type { Account, SignInMethod } from "#/lib/backoffice.ts";
import { formatDay } from "#/lib/format.ts";

const LIVE = new Set(["active", "trialing", "past_due", "scheduled_cancel"]);

export const signInLabels: Record<SignInMethod, string> = {
  passkey: "Passkey",
  google: "Google",
  github: "GitHub",
  email: "Password",
};

const SIGN_IN_ORDER: SignInMethod[] = ["passkey", "google", "github", "email"];

export const signInSummary = (methods: SignInMethod[]) =>
  SIGN_IN_ORDER.filter((method) => methods.includes(method))
    .map((method) => signInLabels[method])
    .join(", ");

const subscriptionNote = (
  subscription: NonNullable<Account["subscription"]>
) => {
  if (!LIVE.has(subscription.status)) {
    return "Subscription ended";
  }
  const cadence = subscription.interval === "year" ? "Yearly" : "Monthly";
  if (subscription.status === "past_due") {
    return `${cadence}, payment past due`;
  }
  if (subscription.current_period_end === null) {
    return cadence;
  }
  const day = formatDay(subscription.current_period_end);
  return subscription.cancel_at_period_end
    ? `${cadence}, ends ${day}`
    : `${cadence}, renews ${day}`;
};

export const planNote = ({ subscription, team }: Account): string | null => {
  const notes = [
    subscription ? subscriptionNote(subscription) : null,
    team
      ? `${team.role === "owner" ? "Owns" : "Member of"} ${team.name}`
      : null,
  ].filter((note) => note !== null);
  return notes.length > 0 ? notes.join(" · ") : null;
};

export const pageSummary = (page: {
  total: number;
  page: number;
  page_size: number;
  users: unknown[];
}) => {
  if (page.users.length === 0) {
    return page.total === 0 ? "No accounts" : `0 of ${page.total}`;
  }
  const first = (page.page - 1) * page.page_size + 1;
  return `${first}–${first + page.users.length - 1} of ${page.total.toLocaleString("en-US")}`;
};
