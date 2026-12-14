import { PLAN_LABELS, formatDuration, formatStorage } from "#/lib/billing.ts";
import type {
  BillingInterval,
  BillingSummary,
  PaidPlanId,
  PlanLimits,
  PlanPrices,
} from "#/lib/billing.ts";
import { planIncludes } from "#/lib/plan-gates.ts";
import type { GatedFeature } from "#/lib/plan-gates.ts";

import { bestEffort } from "./best-effort.ts";
import catalog from "./plan-catalog.json" with { type: "json" };

export const PLAN_CATALOG = catalog as BillingSummary["catalog"];

export type LedgerPlanId = "free" | PaidPlanId;

export interface LedgerPlan {
  id: LedgerPlanId;
  label: string;
  audience: string;
  prices: PlanPrices | null;
  limits: PlanLimits;
}

const AUDIENCES: Record<LedgerPlanId, string> = {
  free: "Nearby sharing, no account",
  multi_team: "Several teams, many domains",
  pro: "One person: devices and links",
  team: "Groups, branding and your team",
};

export const LEDGER_PLANS: LedgerPlan[] = [
  {
    audience: AUDIENCES.free,
    id: "free",
    label: PLAN_LABELS.free,
    limits: PLAN_CATALOG.free,
    prices: null,
  },
  ...PLAN_CATALOG.plans.map((offer) => ({
    audience: AUDIENCES[offer.id],
    id: offer.id,
    label: PLAN_LABELS[offer.id],
    limits: offer.limits,
    prices: offer.prices,
  })),
];

export const monthsFree = (prices: PlanPrices) =>
  Math.round(12 - prices.year / prices.month);

export type LedgerValue =
  | { kind: "text"; text: string; note?: string }
  | { kind: "included" }
  | { kind: "none" };

export interface LedgerRow {
  id: string;
  label: string;
  value: (plan: LedgerPlan) => LedgerValue;
}

const text = (value: string, note?: string): LedgerValue =>
  note ? { kind: "text", note, text: value } : { kind: "text", text: value };

const extraDomainPrice = `$${PLAN_CATALOG.extra_domain.month / 100}`;

const featureRow = (feature: GatedFeature, label: string): LedgerRow => ({
  id: feature,
  label,
  value: ({ id }) =>
    planIncludes(id, feature) ? { kind: "included" } : { kind: "none" },
});

export const LEDGER_ROWS: LedgerRow[] = [
  {
    id: "file",
    label: "Largest file",
    value: ({ limits }) => text(formatStorage(limits.max_file_bytes ?? 0)),
  },
  {
    id: "storage",
    label: "Storage",
    value: ({ limits }) =>
      limits.storage_bytes === null
        ? text(
            `${formatStorage(PLAN_CATALOG.free.daily_bytes)} a day`,
            "per network, no quota"
          )
        : text(formatStorage(limits.storage_bytes)),
  },
  {
    id: "kept",
    label: "Files kept for",
    value: ({ limits }) => text(formatDuration(limits.max_expiry_seconds)),
  },
  {
    id: "people",
    label: "People",
    value: ({ limits }) => text(String(limits.seats)),
  },
  featureRow("devices", "Saved devices, from any network"),
  featureRow("link", "Short links to URLs, files and messages"),
  featureRow("customization", "Link page customization"),
  featureRow("groups", "Groups of devices"),
  featureRow("dashboard", "Dashboard and link activity"),
  featureRow("mcp", "MCP server for AI assistants"),
  {
    id: "domains",
    label: "Custom domains",
    value: ({ id, limits }) => {
      if (limits.custom_domains === 0) {
        return { kind: "none" };
      }
      return id === "multi_team"
        ? text(
            String(limits.custom_domains),
            `then ${extraDomainPrice} each a month`
          )
        : text(String(limits.custom_domains));
    },
  },
  {
    id: "teams",
    label: "Teams",
    value: ({ id }) =>
      id === "team" || id === "multi_team"
        ? { kind: "included" }
        : { kind: "none" },
  },
];

export interface PlanChoice {
  plan: PaidPlanId;
  interval: BillingInterval;
}

const CHOICE_KEY = "phemera:plan-choice";
const PAID_PLANS = new Set<string>(PLAN_CATALOG.plans.map((plan) => plan.id));

export const planChoiceHref = ({ plan, interval }: PlanChoice) =>
  `/?plan=${plan}&cadence=${interval}`;

export function takePlanChoiceFromUrl(): PlanChoice | null {
  const url = new URL(window.location.href);
  const plan = url.searchParams.get("plan");
  if (plan === null || !PAID_PLANS.has(plan)) {
    return null;
  }
  const choice: PlanChoice = {
    interval: url.searchParams.get("cadence") === "year" ? "year" : "month",
    plan: plan as PaidPlanId,
  };
  url.searchParams.delete("plan");
  url.searchParams.delete("cadence");
  window.history.replaceState(window.history.state, "", url);
  bestEffort(() => sessionStorage.setItem(CHOICE_KEY, JSON.stringify(choice)));
  return choice;
}

export function takePlanChoice(): PlanChoice | null {
  try {
    const stored = sessionStorage.getItem(CHOICE_KEY);
    sessionStorage.removeItem(CHOICE_KEY);
    const choice = stored ? (JSON.parse(stored) as Partial<PlanChoice>) : null;
    return choice?.plan && PAID_PLANS.has(choice.plan)
      ? {
          interval: choice.interval === "year" ? "year" : "month",
          plan: choice.plan,
        }
      : null;
  } catch {
    return null;
  }
}
