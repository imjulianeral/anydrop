import { Link } from "@tanstack/react-router";

import { ButtonLink } from "#/components/motion/button/base.tsx";
import { Check } from "#/components/rune-icons.tsx";
import { PLAN_LABELS, formatPrice } from "#/lib/billing.ts";
import type { BillingSummary } from "#/lib/billing.ts";
import { FEATURE_COPY, FEATURE_TIERS, plansWith } from "#/lib/plan-gates.ts";
import type { GatedFeature } from "#/lib/plan-gates.ts";
import { LEDGER_PLANS, PLAN_CATALOG, planChoiceHref } from "#/lib/plans.ts";
import { cn } from "#/lib/utils.ts";

type Offer = BillingSummary["catalog"]["plans"][number];

const audienceOf = (offer: Offer) =>
  LEDGER_PLANS.find((plan) => plan.id === offer.id)?.audience ?? "";

export function PlanShowcase({
  feature,
  signedIn,
  onSignIn,
}: {
  feature: GatedFeature | null;
  signedIn: boolean;
  onSignIn: () => void;
}) {
  if (!feature) {
    return null;
  }
  const tier = FEATURE_TIERS[feature];
  const included = new Set<string>(plansWith(feature));
  const { name, short, summary } = FEATURE_COPY[feature];
  const verb = name.endsWith("s") ? "need" : "needs";

  return (
    <section
      aria-label={`Plans with ${short}`}
      className="flex w-full max-w-3xl flex-col items-center gap-5"
    >
      <div className="flex max-w-md flex-col gap-1.5 text-center">
        <h2 className="text-lg font-medium text-balance">
          {name} {verb} the {PLAN_LABELS[tier]} plan
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {summary}
        </p>
      </div>

      <ul className="bg-background border-border grid w-full gap-1 rounded-3xl border p-1.5 sm:grid-cols-3">
        {PLAN_CATALOG.plans.map((offer) => (
          <PlanColumn
            key={offer.id}
            offer={offer}
            lit={offer.id === tier}
            included={included.has(offer.id)}
            short={short}
          />
        ))}
      </ul>

      <p className="text-muted-foreground text-center text-xs leading-relaxed">
        {signedIn ? null : (
          <>
            <button
              type="button"
              className="text-foreground cursor-pointer rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={onSignIn}
            >
              I already have an account
            </button>
            {" · "}
          </>
        )}
        <Link
          to="/pricing"
          className="text-foreground rounded-sm underline underline-offset-4"
        >
          Compare every plan
        </Link>
      </p>
    </section>
  );
}

function PlanColumn({
  offer,
  lit,
  included,
  short,
}: {
  offer: Offer;
  lit: boolean;
  included: boolean;
  short: string;
}) {
  const label = PLAN_LABELS[offer.id];

  return (
    <li
      className={cn(
        "flex items-center gap-4 rounded-2xl p-4 sm:flex-col sm:items-stretch sm:gap-5 sm:p-5",
        lit && "bg-brand-blue text-brand-ink",
        !included && "opacity-60"
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-none">
        <div>
          <p className="font-medium">{label}</p>
          <p className="hidden text-xs opacity-70 sm:block">
            {audienceOf(offer)}
          </p>
        </div>
        <p className="flex items-baseline gap-1.5">
          <span className="text-2xl leading-none font-medium tracking-tight tabular-nums sm:text-4xl">
            {formatPrice(offer.prices.month)}
          </span>
          <span className="text-xs opacity-70">a month</span>
        </p>
        <p className="flex items-center gap-1.5 text-xs">
          {included ? (
            <>
              <Check aria-hidden="true" className="size-3.5 shrink-0" />
              Includes {short}
            </>
          ) : (
            `No ${short}`
          )}
        </p>
      </div>
      {included ? (
        <ButtonLink
          href={planChoiceHref({ interval: "month", plan: offer.id })}
          variant={lit ? "primary" : "outline"}
          size="sm"
          className="shrink-0 sm:w-full"
          aria-label={`Choose ${label}`}
        >
          <span>
            Choose<span className="hidden sm:inline"> {label}</span>
          </span>
        </ButtonLink>
      ) : null}
    </li>
  );
}
