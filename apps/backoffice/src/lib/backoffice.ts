import { authRequest } from "#/lib/auth.ts";

export const PLAN_IDS = [
  "free",
  "pro",
  "team",
  "multi_team",
  "enterprise",
] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const OVERVIEW_RANGES = [7, 30, 90, 365] as const;
export type OverviewRange = (typeof OVERVIEW_RANGES)[number];
export const DEFAULT_RANGE: OverviewRange = 30;

export interface Operator {
  id: string;
  name: string;
  email: string | null;
}

export interface SeriesDay {
  date: string;
  signups: number;
  revenue_cents: number;
  sends: number;
  links_created: number;
  views: number;
}

export interface UsageTotals {
  links_created: number;
  views: number;
  downloads: number;
  sends: number;
  bytes_sent: number;
}

export interface Overview {
  days: OverviewRange;
  generated_at: string;
  users: {
    total: number;
    new: number;
    new_previous: number;
    paid: number;
    active: number;
    by_plan: { plan: PlanId; count: number }[];
    sign_in: { google: number; github: number; email: number; passkey: number };
  };
  subscriptions: {
    active: number;
    past_due: number;
    canceling: number;
    ended: number;
    monthly: number;
    yearly: number;
    by_plan: { plan: PlanId; count: number; mrr_cents: number }[];
  };
  revenue: {
    currency: "usd";
    collecting: boolean;
    mrr_cents: number;
    arr_cents: number;
    total_cents: number;
    period_cents: number;
    previous_cents: number;
    payments: number;
  };
  activity: {
    current: UsageTotals;
    previous: UsageTotals;
    devices: { total: number; saved: number; active: number };
    teams: number;
    team_members: number;
    custom_domains: number;
    live_links: number;
    live_storage_bytes: number;
    blocked: number;
  };
  series: SeriesDay[];
  recent_signups: {
    id: string;
    name: string;
    email: string | null;
    plan: PlanId;
    created_at: string;
  }[];
  recent_payments: {
    id: string;
    amount_cents: number;
    paid_at: string;
    user_id: string | null;
    name: string | null;
    email: string | null;
    plan: PlanId | null;
  }[];
}

export type SignInMethod = "google" | "github" | "email" | "passkey";

export interface Account {
  id: string;
  name: string;
  email: string | null;
  plan: PlanId;
  operator: boolean;
  created_at: string;
  sign_in: SignInMethod[];
  team: { name: string; role: "owner" | "member" } | null;
  subscription: {
    plan: PlanId;
    interval: "month" | "year";
    status: string;
    extra_domains: number;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  } | null;
  devices: number;
  last_seen_at: string | null;
  paid_cents: number;
}

export interface AccountsPage {
  total: number;
  page: number;
  page_size: number;
  users: Account[];
}

export interface AccountsQuery {
  q: string;
  plan: PlanId | "all";
  page: number;
}

export const getOperator = () =>
  authRequest<{ operator: Operator }>("backoffice/operator");

export const getOverview = (days: OverviewRange) =>
  authRequest<Overview>(`backoffice/overview?days=${days}`);

export const getAccounts = ({ q, plan, page }: AccountsQuery) => {
  const params = new URLSearchParams({ page: String(page) });
  if (q.trim() !== "") {
    params.set("q", q.trim());
  }
  if (plan !== "all") {
    params.set("plan", plan);
  }
  return authRequest<AccountsPage>(`backoffice/users?${params}`);
};
