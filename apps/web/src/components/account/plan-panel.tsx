import NumberFlow from "@number-flow/react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAccountSession } from "#/components/account-session.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import { Loader } from "#/components/motion/loader.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/motion/tabs.tsx";
import { attempt } from "#/lib/attempt.ts";
import {
  PLAN_LABELS,
  cancelPlan,
  formatDuration,
  formatPrice,
  formatStorage,
  getBilling,
  openBillingPortal,
  setExtraDomains,
  startCheckout,
} from "#/lib/billing.ts";
import type {
  BillingInterval,
  BillingSummary,
  PaidPlanId,
  PlanOffer,
} from "#/lib/billing.ts";
import { island } from "#/lib/island.ts";
import { LEDGER_PLANS, monthsFree } from "#/lib/plans.ts";
import type { PlanChoice } from "#/lib/plans.ts";
import { cn } from "#/lib/utils.ts";

const ACTIVATION_POLL_MS = 2000;
const ACTIVATION_POLLS = 6;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const GRANTING = new Set([
  "active",
  "trialing",
  "past_due",
  "scheduled_cancel",
]);

const WHOLE_DOLLARS = {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency",
} as const;

const audienceOf = (plan: PaidPlanId) =>
  LEDGER_PLANS.find((entry) => entry.id === plan)?.audience ?? "";

export function PlanPanel({
  awaitingActivation = false,
  picked = null,
}: {
  awaitingActivation?: boolean;
  picked?: PlanChoice | null;
}) {
  const { refresh } = useAccountSession();
  const [billing, setBilling] = useState<BillingSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cadence, setCadence] = useState<BillingInterval>(
    picked?.interval ?? "month"
  );
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    () =>
      attempt(
        async () => {
          const summary = await getBilling();
          setBilling(summary);
          if (summary.subscription && !picked) {
            setCadence(summary.subscription.interval);
          }
          return summary;
        },
        {
          onError: (caught) =>
            setLoadError(
              caught instanceof Error
                ? caught.message
                : "Could not load your plan."
            ),
        }
      ),
    [picked]
  );

  useEffect(() => {
    let polls = awaitingActivation ? ACTIVATION_POLLS : 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const summary = await load();
      if (summary && polls > 0 && summary.own_plan === "free") {
        polls -= 1;
        timer = setTimeout(() => void poll(), ACTIVATION_POLL_MS);
      } else if (summary && awaitingActivation && summary.own_plan !== "free") {
        await refresh();
      }
    };
    void poll();
    return () => clearTimeout(timer);
  }, [awaitingActivation, load, refresh]);

  const run = async (
    key: string,
    task: (csrf: string) => Promise<void>,
    failure: string
  ) => {
    setBusy(key);
    await attempt(
      async () => {
        const session = await refresh();
        await task(session.csrf_token);
      },
      {
        onError: (caught) => island.error(failure, caught),
        onSettled: () => setBusy(null),
      }
    );
  };

  const choose = (plan: PaidPlanId) =>
    run(
      plan,
      async (csrf) => {
        const { url, billing: next } = await startCheckout(csrf, plan, cadence);
        if (url && !next.local) {
          window.location.assign(url);
          return;
        }
        setBilling(next);
        await refresh();
        island.success("Plan changed", `You're on ${PLAN_LABELS[plan]} now.`);
      },
      "Could not change your plan"
    );

  const manage = () =>
    run(
      "portal",
      async (csrf) => {
        const { url } = await openBillingPortal(csrf);
        window.location.assign(url);
      },
      "Could not open billing"
    );

  const cancel = () =>
    run(
      "cancel",
      async (csrf) => {
        const next = await cancelPlan(csrf);
        setBilling(next);
        await refresh();
        island.success("Plan cancelled", cancelledNotice(next));
      },
      "Could not cancel your plan"
    );

  if (loadError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {loadError}
      </p>
    );
  }
  if (!billing) {
    return <Loader label="Loading your plan" variant="dots" />;
  }

  const { subscription } = billing;
  const activeSubscription = grantingSubscription(billing);
  const locked = billing.inherited || billing.own_plan === "enterprise";
  const cancellable = cancellableSubscription(billing);
  const firstPrices = billing.catalog.plans[0]?.prices;
  const saving = firstPrices ? monthsFree(firstPrices) : 0;

  return (
    <div className="flex flex-col gap-6" aria-busy={busy !== null}>
      <CurrentPlan billing={billing} />

      {locked ? null : (
        <section className="flex flex-col gap-3" aria-label="Change plan">
          <div className="flex items-center justify-between gap-3">
            <Tabs
              variant="pill"
              value={cadence}
              onValueChange={(value) =>
                setCadence(value === "year" ? "year" : "month")
              }
            >
              <TabsList>
                <TabsTrigger value="month">Monthly</TabsTrigger>
                <TabsTrigger value="year">Yearly</TabsTrigger>
              </TabsList>
            </Tabs>
            {saving > 0 ? (
              <p className="text-muted-foreground text-xs">
                Yearly: {saving} months free
              </p>
            ) : null}
          </div>
          <ul className="border-border divide-border divide-y overflow-hidden rounded-2xl border">
            {billing.catalog.plans.map((offer) => (
              <PlanOption
                key={offer.id}
                offer={offer}
                interval={cadence}
                current={
                  activeSubscription?.plan === offer.id &&
                  activeSubscription.interval === cadence
                }
                picked={picked?.plan === offer.id}
                primary={
                  picked
                    ? picked.plan === offer.id
                    : activeSubscription === null
                }
                hasSubscription={activeSubscription !== null}
                busy={busy}
                onChoose={() => void choose(offer.id)}
              />
            ))}
          </ul>
          <Link
            to="/pricing"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-1 self-start rounded-sm text-xs underline underline-offset-4 outline-none focus-visible:ring-2"
          >
            Compare every plan side by side
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </Link>
        </section>
      )}

      {billing.own_plan === "multi_team" && subscription ? (
        <ExtraDomains
          key={subscription.extra_domains}
          billing={billing}
          busy={busy === "domains"}
          onSave={(count) =>
            run(
              "domains",
              async (csrf) => {
                const { url, billing: next } = await setExtraDomains(
                  csrf,
                  count
                );
                if (url) {
                  window.location.assign(url);
                  return;
                }
                setBilling(next);
                island.success(
                  "Domains updated",
                  `${count} extra ${count === 1 ? "domain" : "domains"}.`
                );
              },
              "Could not change your domains"
            )
          }
        />
      ) : null}

      {subscription?.managed ? (
        <StatefulButton
          variant="secondary"
          className="w-full"
          state={busy === "portal" ? "loading" : "idle"}
          loadingText="Opening Creem"
          disabled={busy !== null}
          onClick={() => void manage()}
        >
          Payment method and invoices
        </StatefulButton>
      ) : null}

      {cancellable ? (
        <CancelPlan
          plan={PLAN_LABELS[cancellable.plan]}
          periodEnd={cancellable.current_period_end}
          busy={busy === "cancel"}
          disabled={busy !== null}
          onConfirm={() => void cancel()}
        />
      ) : null}

      {billing.local ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          Billing runs in local mode here: choosing a plan applies it without
          Creem.
        </p>
      ) : (
        <p className="text-muted-foreground text-xs leading-relaxed">
          Prices in US dollars, plus any sales tax or VAT where you live.
          Payments are handled by Creem, our merchant of record; the{" "}
          <Link className="text-foreground underline" to="/privacy">
            privacy notice
          </Link>{" "}
          explains what we share with it. Plans renew until you cancel, as the{" "}
          <Link className="text-foreground underline" to="/terms">
            terms of service
          </Link>{" "}
          describe.
        </p>
      )}
    </div>
  );
}

function CurrentPlan({ billing }: { billing: BillingSummary }) {
  const { limits, usage, subscription } = billing;
  const status = statusLine(billing);

  return (
    <section className="flex flex-col gap-3" aria-label="Current plan">
      <div className="bg-brand-blue text-brand-ink flex flex-col gap-5 rounded-2xl p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs opacity-70">Your plan</p>
            <p className="text-3xl leading-tight font-medium tracking-tight">
              {PLAN_LABELS[billing.plan]}
            </p>
          </div>
          {status ? (
            <p className="pb-1 text-right text-xs opacity-70">{status}</p>
          ) : null}
        </div>
        {limits.storage_bytes === null ? null : (
          <StorageMeter
            used={usage.storage_bytes}
            total={limits.storage_bytes}
          />
        )}
        <dl className="border-brand-ink/15 grid grid-cols-3 gap-3 border-t pt-4">
          {planSpecs(billing).map((spec) => (
            <div key={spec.label}>
              <dt className="text-xs opacity-70">{spec.label}</dt>
              <dd className="text-sm font-medium tabular-nums">{spec.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {billing.plan === "free" ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          Free has no storage quota. One network can upload up to{" "}
          {formatStorage(billing.catalog.free.daily_bytes)} a day.
        </p>
      ) : null}
      {billing.inherited ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          You work under your team’s plan and share its storage. The team owner
          manages billing.
        </p>
      ) : null}
      {subscription?.status === "past_due" ? (
        <p role="alert" className="text-destructive text-xs leading-relaxed">
          Your last payment didn’t go through. Creem is retrying; update your
          card to keep your plan.
        </p>
      ) : null}
    </section>
  );
}

function planSpecs({ limits }: BillingSummary) {
  return [
    {
      label: "Largest file",
      value:
        limits.max_file_bytes === null
          ? "Any size"
          : formatStorage(limits.max_file_bytes),
    },
    {
      label: "Kept for",
      value: formatDuration(limits.max_expiry_seconds),
    },
    {
      label: "People",
      value: String(limits.seats),
    },
  ];
}

function statusLine({ subscription, plan }: BillingSummary) {
  if (!subscription || subscription.plan !== plan) {
    return "";
  }
  const cadence = subscription.interval === "year" ? "Yearly" : "Monthly";
  if (!subscription.current_period_end) {
    return cadence;
  }
  const date = dateFormat.format(new Date(subscription.current_period_end));
  return subscription.cancel_at_period_end
    ? `Ends ${date}`
    : `${cadence} · renews ${date}`;
}

function grantingSubscription({ subscription }: BillingSummary) {
  return subscription && GRANTING.has(subscription.status)
    ? subscription
    : null;
}

function cancellableSubscription({
  subscription,
  own_plan,
  inherited,
}: BillingSummary) {
  const cancellable =
    !inherited &&
    subscription !== null &&
    subscription.plan === own_plan &&
    GRANTING.has(subscription.status) &&
    !subscription.cancel_at_period_end;
  return cancellable ? subscription : null;
}

function cancelledNotice({ subscription }: BillingSummary) {
  const end = subscription?.current_period_end;
  return end
    ? `It stays until ${dateFormat.format(new Date(end))}.`
    : "You're on the free plan now.";
}

function CancelPlan({
  plan,
  periodEnd,
  busy,
  disabled,
  onConfirm,
}: {
  plan: string;
  periodEnd: string | null;
  busy: boolean;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        variant="ghost"
        className="w-full"
        disabled={disabled}
        onClick={() => setConfirming(true)}
      >
        Cancel plan
      </Button>
    );
  }

  const outcome = periodEnd
    ? `It stays until ${dateFormat.format(new Date(periodEnd))}, then your account moves to the free plan. Nothing more is charged.`
    : "Your account moves to the free plan now.";

  return (
    <section
      className="border-destructive/40 flex flex-col gap-3 rounded-2xl border p-3"
      aria-label="Cancel plan"
    >
      <p className="text-sm">
        Cancel {plan}? {outcome}
      </p>
      <div className="flex gap-2">
        <Button
          variant="ghost"
          className="flex-1"
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          Keep plan
        </Button>
        <StatefulButton
          variant="outline"
          className="border-destructive text-destructive hover:border-destructive hover:bg-destructive/10 hover:text-destructive flex-1"
          state={busy ? "loading" : "idle"}
          loadingText="Cancelling"
          disabled={disabled}
          onClick={onConfirm}
        >
          Cancel plan
        </StatefulButton>
      </div>
    </section>
  );
}

function StorageMeter({ used, total }: { used: number; total: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <meter
        className="plan-storage-meter plan-storage-meter-on-field h-1.5 w-full"
        aria-label="Storage in use"
        min={0}
        max={total}
        value={Math.min(used, total)}
        high={total * 0.9}
        optimum={0}
      />
      <p className="text-xs tabular-nums opacity-70">
        {formatStorage(used)} of {formatStorage(total)} in live transfers
      </p>
    </div>
  );
}

function PlanOption({
  offer,
  interval,
  current,
  picked,
  primary,
  hasSubscription,
  busy,
  onChoose,
}: {
  offer: PlanOffer;
  interval: BillingInterval;
  current: boolean;
  picked: boolean;
  primary: boolean;
  hasSubscription: boolean;
  busy: string | null;
  onChoose: () => void;
}) {
  const { limits } = offer;
  const label = PLAN_LABELS[offer.id];
  const row = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (picked) {
      row.current?.scrollIntoView({ block: "nearest" });
    }
  }, [picked]);
  const specs = [
    { label: "Storage", value: formatStorage(limits.storage_bytes ?? 0) },
    { label: "Largest file", value: formatStorage(limits.max_file_bytes ?? 0) },
    { label: "People", value: String(limits.seats) },
    ...(limits.custom_domains > 0
      ? [{ label: "Domains", value: String(limits.custom_domains) }]
      : []),
  ];

  return (
    <li
      ref={row}
      className={cn("flex flex-col gap-4 p-4", picked && "bg-brand-blue/10")}
      aria-current={current ? "true" : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{label}</p>
          <p className="text-muted-foreground text-xs">
            {audienceOf(offer.id)}
          </p>
        </div>
        <p className="flex flex-col items-end leading-none">
          <span className="text-3xl leading-none font-medium tracking-tight tabular-nums">
            <NumberFlow
              value={offer.prices[interval] / 100}
              format={WHOLE_DOLLARS}
              locales="en-US"
            />
          </span>
          <span className="text-muted-foreground text-xs">
            {interval === "year" ? "a year" : "a month"}
          </span>
        </p>
      </div>
      <dl className="grid grid-cols-4 gap-2">
        {specs.map((spec) => (
          <div key={spec.label}>
            <dt className="text-muted-foreground text-2xs">{spec.label}</dt>
            <dd className="text-sm font-medium tabular-nums">{spec.value}</dd>
          </div>
        ))}
      </dl>
      {current ? (
        <p className="text-muted-foreground text-xs font-medium">
          This is your plan.
        </p>
      ) : (
        <StatefulButton
          variant={primary ? "primary" : "secondary"}
          className="w-full"
          state={busy === offer.id ? "loading" : "idle"}
          loadingText={hasSubscription ? "Switching" : "Opening checkout"}
          disabled={busy !== null}
          onClick={onChoose}
        >
          {hasSubscription ? `Switch to ${label}` : `Choose ${label}`}
        </StatefulButton>
      )}
    </li>
  );
}

function ExtraDomains({
  billing,
  busy,
  onSave,
}: {
  billing: BillingSummary;
  busy: boolean;
  onSave: (count: number) => Promise<void>;
}) {
  const saved = billing.subscription?.extra_domains ?? 0;
  const [count, setCount] = useState(saved);
  const included = billing.limits.custom_domains;
  const price = billing.subscription
    ? billing.catalog.extra_domain[billing.subscription.interval]
    : 0;
  const per = billing.subscription?.interval === "year" ? "a year" : "a month";
  const minimum = Math.max(0, (billing.domains?.used ?? 0) - included);

  return (
    <section className="flex flex-col gap-3" aria-label="Extra domains">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Extra domains</p>
        <p className="text-muted-foreground text-xs leading-relaxed">
          Multi Team includes {included}. Each one more is {formatPrice(price)}{" "}
          {per}.
        </p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="One fewer domain"
            disabled={busy || count <= minimum}
            onClick={() => setCount((value) => Math.max(minimum, value - 1))}
          >
            −
          </Button>
          <output className="w-8 text-center tabular-nums" aria-live="polite">
            {count}
          </output>
          <Button
            variant="outline"
            size="icon"
            aria-label="One more domain"
            disabled={busy}
            onClick={() => setCount((value) => value + 1)}
          >
            +
          </Button>
        </div>
        <StatefulButton
          variant="secondary"
          state={busy ? "loading" : "idle"}
          loadingText="Saving"
          disabled={busy || count === saved}
          onClick={() => void onSave(count)}
        >
          Save
        </StatefulButton>
      </div>
    </section>
  );
}
