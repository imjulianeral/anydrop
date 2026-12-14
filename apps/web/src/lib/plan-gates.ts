import type { PlanId } from "#/lib/auth.ts";
import type { PaidPlanId } from "#/lib/billing.ts";

import catalog from "./plan-catalog.json" with { type: "json" };

export type GatedFeature =
  | "devices"
  | "link"
  | "customization"
  | "groups"
  | "dashboard"
  | "mcp";

export const FEATURE_TIERS = catalog.features as Record<
  GatedFeature,
  PaidPlanId
>;

export const FEATURE_COPY: Record<
  GatedFeature,
  { name: string; short: string; summary: string }
> = {
  customization: {
    name: "Link page customization",
    short: "link page customization",
    summary:
      "Put your logo, title and background on the page your links open, and serve it from your own domain.",
  },
  dashboard: {
    name: "The dashboard",
    short: "the dashboard",
    summary: "See your transfers, your links and who opened them in one place.",
  },
  devices: {
    name: "Your devices",
    short: "saved devices",
    summary:
      "Save your phone, laptop and tablet to your account and reach them from any network.",
  },
  groups: {
    name: "Groups",
    short: "groups",
    summary: "Send to several devices at once, wherever they are.",
  },
  mcp: {
    name: "The MCP server",
    short: "the MCP server",
    summary:
      "Let an AI assistant such as Claude create links, read their activity and send to your devices.",
  },
  link: {
    name: "Links",
    short: "links",
    summary:
      "Shorten a web address, or create a link to a file or a message for someone who isn’t nearby.",
  },
};

const TIERS: PaidPlanId[] = ["pro", "team", "multi_team"];

export const plansWith = (feature: GatedFeature): PaidPlanId[] =>
  TIERS.slice(TIERS.indexOf(FEATURE_TIERS[feature]));

export const planIncludes = (
  plan: PlanId | null | undefined,
  feature: GatedFeature
): boolean =>
  plan === "enterprise" ||
  plansWith(feature).some((included) => included === plan);

export const planAllows = (
  plan: PlanId | null | undefined,
  feature: GatedFeature
): boolean => plan === undefined || planIncludes(plan, feature);
