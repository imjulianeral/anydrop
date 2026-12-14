import { Link } from "@tanstack/react-router";
import { useId } from "react";

import { Button, ButtonLink } from "#/components/motion/button/base.tsx";
import { X } from "#/components/rune-icons.tsx";
import { Button as IconButton } from "#/components/ui/button.tsx";
import { PLAN_LABELS, formatPrice } from "#/lib/billing.ts";
import { FEATURE_COPY, FEATURE_TIERS, plansWith } from "#/lib/plan-gates.ts";
import type { GatedFeature } from "#/lib/plan-gates.ts";
import { PLAN_CATALOG, planChoiceHref } from "#/lib/plans.ts";

export function PlanGate({
  feature,
  signedIn,
  onSignIn,
  existing,
  onClose,
}: {
  feature: GatedFeature;
  signedIn: boolean;
  onSignIn: () => void;
  existing?: { label: string; onOpen: () => void } | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const tier = FEATURE_TIERS[feature];
  const { name, summary } = FEATURE_COPY[feature];
  const included =
    plansWith(feature).length > 1
      ? `${PLAN_LABELS[tier]} and up`
      : PLAN_LABELS[tier];
  const price = PLAN_CATALOG.plans.find((offer) => offer.id === tier)?.prices
    .month;
  const verb = name.endsWith("s") ? "need" : "needs";

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-5 p-1">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2
            id={titleId}
            className="text-lg leading-tight font-medium text-balance"
          >
            {name} {verb} the {PLAN_LABELS[tier]} plan
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {summary}
          </p>
        </div>
        <IconButton
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
        >
          <X />
        </IconButton>
      </div>

      <dl className="bg-brand-blue text-brand-ink flex items-start justify-between gap-4 rounded-2xl p-5">
        <div>
          <dt className="text-xs opacity-70">
            {signedIn ? "Only on" : "Only with an account on"}
          </dt>
          <dd className="font-medium">{included}</dd>
        </div>
        {price === undefined ? null : (
          <div className="shrink-0 text-right">
            <dt className="text-xs opacity-70">From</dt>
            <dd className="font-medium tabular-nums">
              {formatPrice(price)} a month
            </dd>
          </div>
        )}
      </dl>

      <div className="flex flex-col gap-2">
        <ButtonLink
          href={planChoiceHref({ interval: "month", plan: tier })}
          className="w-full"
        >
          {signedIn
            ? `Choose ${PLAN_LABELS[tier]}`
            : `Create an account and choose ${PLAN_LABELS[tier]}`}
        </ButtonLink>
        {signedIn ? null : (
          <Button variant="outline" className="w-full" onClick={onSignIn}>
            I already have an account
          </Button>
        )}
        {existing ? (
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => existing.onOpen()}
          >
            {existing.label}
          </Button>
        ) : null}
      </div>

      <p className="text-muted-foreground text-xs leading-relaxed">
        Sharing with devices on your network stays free, with no account.{" "}
        <Link
          to="/pricing"
          className="text-foreground rounded-sm underline underline-offset-4"
        >
          Compare the plans
        </Link>
      </p>
    </section>
  );
}
