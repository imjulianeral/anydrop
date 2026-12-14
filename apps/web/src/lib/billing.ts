import { authRequest } from "#/lib/auth.ts";
import type { PlanId } from "#/lib/auth.ts";

export type PaidPlanId = "pro" | "team" | "multi_team";
export type BillingInterval = "month" | "year";

export interface PlanLimits {
  storage_bytes: number | null;
  max_file_bytes: number | null;
  max_expiry_seconds: number;
  seats: number;
  custom_domains: number;
}

export type PlanPrices = Record<BillingInterval, number>;

export interface PlanOffer {
  id: PaidPlanId;
  prices: PlanPrices;
  limits: PlanLimits;
}

export interface BillingSubscription {
  plan: PaidPlanId;
  interval: BillingInterval;
  status: string;
  extra_domains: number;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  managed: boolean;
}

export interface BillingSummary {
  plan: PlanId;
  own_plan: PlanId;
  inherited: boolean;
  limits: PlanLimits;
  usage: { storage_bytes: number };
  subscription: BillingSubscription | null;
  catalog: {
    plans: PlanOffer[];
    extra_domain: PlanPrices;
    free: PlanLimits & { daily_bytes: number };
    features: Record<string, PaidPlanId>;
  };
  domains: { used: number; allowed: number } | null;
  local: boolean;
}

export const PLAN_LABELS: Record<PlanId, string> = {
  enterprise: "Enterprise",
  free: "Free",
  multi_team: "Multi Team",
  pro: "Pro",
  team: "Team",
};

export const getBilling = () => authRequest<BillingSummary>("billing");

export const startCheckout = (
  csrfToken: string,
  plan: PaidPlanId,
  interval: BillingInterval
) =>
  authRequest<{ url: string | null; billing: BillingSummary }>(
    "billing/checkout",
    csrfToken,
    { interval, plan }
  );

export const openBillingPortal = (csrfToken: string) =>
  authRequest<{ url: string }>("billing/portal", csrfToken);

export const cancelPlan = (csrfToken: string) =>
  authRequest<BillingSummary>("billing/cancel", csrfToken);

export const setExtraDomains = (csrfToken: string, count: number) =>
  authRequest<{ url: string | null; billing: BillingSummary }>(
    "billing/extra_domains",
    csrfToken,
    { count },
    "PUT"
  );

const usd = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
  style: "currency",
});

export const formatPrice = (cents: number) => usd.format(cents / 100);

export function formatStorage(bytes: number) {
  const units = [
    [1e12, "TB"],
    [1e9, "GB"],
    [1e6, "MB"],
  ] as const;
  for (const [size, unit] of units) {
    if (bytes >= size) {
      const value = Math.round((bytes / size) * 10) / 10;
      return `${value} ${unit}`;
    }
  }
  return `${Math.round(bytes / 1e3)} KB`;
}

export function formatDuration(seconds: number) {
  const days = seconds / 86_400;
  if (days >= 1) {
    return days === 1 ? "24 hours" : `${days} days`;
  }
  return `${Math.round(seconds / 3600)} hours`;
}

export const planHasTeams = (plan: PlanId | null | undefined) =>
  plan === "team" || plan === "multi_team" || plan === "enterprise";

export type BillingReturn = "success" | "canceled" | "portal";

export function takeBillingReturn(): BillingReturn | null {
  const url = new URL(window.location.href);
  const state = url.searchParams.get("billing");
  if (state !== "success" && state !== "canceled" && state !== "portal") {
    return null;
  }
  url.searchParams.delete("billing");
  window.history.replaceState(window.history.state, "", url);
  return state;
}
