import NumberFlow from "@number-flow/react";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useTheme } from "next-themes";
import { useState } from "react";
import type { ReactNode } from "react";

import { DocLinks } from "#/components/doc-page.tsx";
import { ButtonLink } from "#/components/motion/button/base.tsx";
import { ShaderBackground } from "#/components/motion/shader-background.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/motion/tabs.tsx";
import { PhemeraLogo } from "#/components/phemera-logo.tsx";
import { PLAN_LABELS, formatPrice, formatStorage } from "#/lib/billing.ts";
import type { BillingInterval } from "#/lib/billing.ts";
import { SPRING_LAYOUT } from "#/lib/ease.ts";
import { useBackdropPixels } from "#/lib/hooks/use-backdrop-pixels.ts";
import { useHydrated } from "#/lib/hooks/use-hydrated.ts";
import {
  LEDGER_PLANS,
  LEDGER_ROWS,
  PLAN_CATALOG,
  monthsFree,
  planChoiceHref,
} from "#/lib/plans.ts";
import type { LedgerPlan, LedgerPlanId, LedgerValue } from "#/lib/plans.ts";
import { SHARE_BACKGROUND_SHADER } from "#/lib/share-shaders.ts";
import { cn } from "#/lib/utils.ts";

const WHOLE_DOLLARS = {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency",
} as const;

const EVERY_PLAN = [
  "End-to-end encryption, on by default",
  "Nearby sharing, no account needed",
  "No ads",
];

const extraDomain = PLAN_CATALOG.extra_domain;
const includedDomains =
  PLAN_CATALOG.plans.find((plan) => plan.id === "multi_team")?.limits
    .custom_domains ?? 0;

const BILLING_NOTES: { term: string; detail: string }[] = [
  {
    detail:
      "Switch plans at any time from Plan & billing in your account. Payment methods, invoices and cancellation are in Creem’s customer portal, one click from there.",
    term: "Changing or cancelling",
  },
  {
    detail:
      "Everyone on a team works under the owner’s plan and shares its storage. Only the owner is billed.",
    term: "Teams",
  },
  {
    detail:
      "Storage counts the files that are still live, so it frees itself as transfers expire.",
    term: "Storage",
  },
  {
    detail: `Free uploads have no storage quota. Instead, one network can upload up to ${formatStorage(PLAN_CATALOG.free.daily_bytes)} a day.`,
    term: "The free plan",
  },
  {
    detail: `${PLAN_LABELS.multi_team} includes ${includedDomains} custom domains. Each one more is ${formatPrice(extraDomain.month)} a month, or ${formatPrice(extraDomain.year)} a year.`,
    term: "Extra domains",
  },
  {
    detail:
      "The account moves to Free. A team keeps sharing, but its link pages, invitations and custom domains stop.",
    term: "If a plan ends",
  },
];

const PILL_LINK =
  "bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring focus-visible:ring-offset-background inline-flex h-10 shrink-0 items-center justify-center rounded-full px-5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

export function PricingPage() {
  const [cadence, setCadence] = useState<BillingInterval>("month");
  const [lit, setLit] = useState<LedgerPlanId>("pro");

  return (
    <div className="bg-background text-foreground selection:bg-brand-blue selection:text-brand-ink relative min-h-svh overflow-x-clip">
      <PricingBackdrop />
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-6">
        <Link
          to="/"
          aria-label="Phemera home"
          className="focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-4"
        >
          <PhemeraLogo className="h-6 w-auto sm:h-7" />
        </Link>
        <div className="flex items-center gap-6">
          <div className="hidden sm:block">
            <DocLinks />
          </div>
          <Link to="/" className={PILL_LINK} aria-label="Open Phemera">
            <span className="sm:hidden">Open app</span>
            <span className="hidden sm:inline">Open Phemera</span>
          </Link>
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-6xl flex-col gap-24 px-6 pt-8 pb-24 sm:pt-12 lg:gap-32">
        <section
          aria-labelledby="pricing-title"
          className="flex flex-col gap-10 lg:gap-12"
        >
          <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <div className="flex max-w-2xl flex-col gap-5">
              <h1
                id="pricing-title"
                className="leading-display text-5xl font-medium tracking-tight text-balance sm:text-6xl lg:text-7xl"
              >
                Free nearby. Plans for everything farther.
              </h1>
              <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
                Sharing with devices on your network is free and needs no
                account. Plans add your saved devices, links for anyone, bigger
                files and your team. Everything is encrypted in your browser
                first.
              </p>
            </div>
            <div className="lg:hidden">
              <CadenceSwitch cadence={cadence} onChange={setCadence} />
            </div>
          </div>

          <Ledger
            cadence={cadence}
            lit={lit}
            onLight={setLit}
            onCadenceChange={setCadence}
          />
          <PocketLedger cadence={cadence} lit={lit} onLight={setLit} />
        </section>

        <BillingNotes />
        <Closing />
      </main>

      <footer className="relative mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 pb-10 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm">
          Prices in US dollars, before sales tax or VAT. Payments by Creem.
        </p>
        <DocLinks />
      </footer>
    </div>
  );
}

function PricingBackdrop() {
  const hydrated = useHydrated();
  return hydrated ? <Filaments /> : null;
}

function Filaments() {
  const { resolvedTheme } = useTheme();
  const maxPixelCount = useBackdropPixels();
  const dark = resolvedTheme === "dark";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-svh"
    >
      <ShaderBackground
        className="absolute inset-0"
        colorBack={dark ? "#0a0a0a" : "#ffffff"}
        colorFront={dark ? "#ffffff" : "#0a0a0a"}
        colorMid="#47a6ff"
        maxPixelCount={maxPixelCount}
        speed={0.3}
        variant={SHARE_BACKGROUND_SHADER}
      />
      <div className="from-background/75 via-background/40 to-background absolute inset-0 bg-linear-to-b" />
    </div>
  );
}

const firstPaidPrices = LEDGER_PLANS.find((plan) => plan.prices)?.prices;
const YEARLY_SAVING = firstPaidPrices
  ? `${monthsFree(firstPaidPrices)} months free`
  : null;

function CadenceSwitch({
  cadence,
  compact = false,
  onChange,
}: {
  cadence: BillingInterval;
  compact?: boolean;
  onChange: (cadence: BillingInterval) => void;
}) {
  return (
    <Tabs
      variant="pill"
      value={cadence}
      onValueChange={(value) => onChange(value === "year" ? "year" : "month")}
    >
      <TabsList>
        <TabsTrigger value="month">Monthly</TabsTrigger>
        <TabsTrigger value="year">
          Yearly{!compact && YEARLY_SAVING ? ` · ${YEARLY_SAVING}` : ""}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

const planIndex = (id: LedgerPlanId) =>
  LEDGER_PLANS.findIndex((plan) => plan.id === id);

const dollars = (plan: LedgerPlan, cadence: BillingInterval) =>
  plan.prices ? plan.prices[cadence] / 100 : 0;

function priceNotes(plan: LedgerPlan, cadence: BillingInterval) {
  if (!plan.prices) {
    return { per: "No card, no account", saving: null };
  }
  return cadence === "year"
    ? { per: "a year", saving: `${monthsFree(plan.prices)} months free` }
    : { per: "a month", saving: `or ${formatPrice(plan.prices.year)} a year` };
}

function LedgerMark({ value }: { value: LedgerValue }) {
  if (value.kind === "included") {
    return (
      <>
        <Check aria-hidden="true" className="size-5" />
        <span className="sr-only">Included</span>
      </>
    );
  }
  if (value.kind === "none") {
    return (
      <>
        <span
          aria-hidden="true"
          className="inline-block h-px w-4 bg-current opacity-40"
        />
        <span className="sr-only">Not included</span>
      </>
    );
  }
  return (
    <>
      <span className="block text-lg font-medium tabular-nums lg:text-xl">
        {value.text}
      </span>
      {value.note ? (
        <span className="mt-0.5 block text-xs opacity-70">{value.note}</span>
      ) : null}
    </>
  );
}

function PlanButton({
  plan,
  cadence,
  lit,
  roomy = false,
  onFocus,
}: {
  plan: LedgerPlan;
  cadence: BillingInterval;
  lit: boolean;
  roomy?: boolean;
  onFocus?: () => void;
}) {
  const { id } = plan;
  const paid = id !== "free";
  return (
    <ButtonLink
      href={paid ? planChoiceHref({ interval: cadence, plan: id }) : "/"}
      variant={lit ? "primary" : "outline"}
      className="w-full px-3"
      aria-label={paid ? `Choose ${plan.label}` : "Start sharing for free"}
      onFocus={onFocus}
    >
      {paid ? (
        <span>
          Choose
          <span className={cn(!roomy && "hidden xl:inline")}>
            {" "}
            {plan.label}
          </span>
        </span>
      ) : (
        "Start free"
      )}
    </ButtonLink>
  );
}

function EveryPlan() {
  return (
    <div className="border-border flex flex-col gap-x-10 gap-y-3 border-t px-6 py-6 text-sm md:flex-row md:flex-wrap md:items-center md:px-7">
      <p className="text-muted-foreground">On every plan</p>
      <ul className="flex flex-col gap-x-8 gap-y-2 md:flex-row md:flex-wrap">
        {EVERY_PLAN.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <Check
              aria-hidden="true"
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
            />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface LedgerProps {
  cadence: BillingInterval;
  lit: LedgerPlanId;
  onLight: (plan: LedgerPlanId) => void;
}

function Ledger({
  cadence,
  lit,
  onLight,
  onCadenceChange,
}: LedgerProps & { onCadenceChange: (cadence: BillingInterval) => void }) {
  const reduce = useReducedMotion();

  return (
    <div className="bg-background border-border hidden rounded-3xl border md:block">
      <div className="relative">
        <motion.div
          aria-hidden="true"
          className="bg-brand-blue absolute -top-3 bottom-3 left-3/11 w-2/11 rounded-2xl"
          initial={false}
          animate={{ x: `${planIndex(lit) * 100}%` }}
          transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
        />
        <table className="relative w-full table-fixed border-collapse text-left">
          <caption className="sr-only">
            Phemera plans compared: price, limits and features.
          </caption>
          <colgroup>
            <col className="w-3/11" />
            {LEDGER_PLANS.map((plan) => (
              <col key={plan.id} className="w-2/11" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <td className="px-7 pt-7 align-top">
                <div className="hidden flex-col items-start gap-3 lg:flex">
                  <CadenceSwitch
                    compact
                    cadence={cadence}
                    onChange={onCadenceChange}
                  />
                  {YEARLY_SAVING ? (
                    <p className="text-muted-foreground text-sm">
                      Yearly comes with {YEARLY_SAVING}.
                    </p>
                  ) : null}
                </div>
              </td>
              {LEDGER_PLANS.map((plan) => (
                <LedgerCell
                  key={plan.id}
                  as="th"
                  scope="col"
                  lit={plan.id === lit}
                  className="px-4 pt-7 pb-1 align-top font-normal lg:px-5"
                  onLight={() => onLight(plan.id)}
                >
                  <span className="block text-lg font-medium">
                    {plan.label}
                  </span>
                  <span className="mt-1 block text-sm text-pretty opacity-70">
                    {plan.audience}
                  </span>
                </LedgerCell>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th
                scope="row"
                className="text-muted-foreground px-7 pt-6 pb-7 align-bottom text-sm font-normal"
              >
                Price
              </th>
              {LEDGER_PLANS.map((plan) => {
                const notes = priceNotes(plan, cadence);
                return (
                  <LedgerCell
                    key={plan.id}
                    lit={plan.id === lit}
                    className="px-4 pt-6 pb-7 align-top lg:px-5"
                    onLight={() => onLight(plan.id)}
                  >
                    <span className="block text-4xl leading-none font-medium tracking-tight tabular-nums lg:text-5xl xl:text-6xl">
                      <NumberFlow
                        value={dollars(plan, cadence)}
                        format={WHOLE_DOLLARS}
                        locales="en-US"
                      />
                    </span>
                    <span className="mt-3 block text-sm">{notes.per}</span>
                    {notes.saving ? (
                      <span className="block text-sm opacity-70">
                        {notes.saving}
                      </span>
                    ) : null}
                  </LedgerCell>
                );
              })}
            </tr>
            {LEDGER_ROWS.map((row) => (
              <tr key={row.id}>
                <th
                  scope="row"
                  className="border-border text-muted-foreground border-t px-7 py-4 align-top text-sm font-normal"
                >
                  {row.label}
                </th>
                {LEDGER_PLANS.map((plan) => (
                  <LedgerCell
                    key={plan.id}
                    ruled
                    lit={plan.id === lit}
                    className="px-4 py-4 align-top lg:px-5"
                    onLight={() => onLight(plan.id)}
                  >
                    <LedgerMark value={row.value(plan)} />
                  </LedgerCell>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">
                <span className="sr-only">Get started</span>
              </th>
              {LEDGER_PLANS.map((plan) => (
                <LedgerCell
                  key={plan.id}
                  ruled
                  lit={plan.id === lit}
                  className="px-4 pt-5 pb-8 lg:px-5"
                  onLight={() => onLight(plan.id)}
                >
                  <PlanButton
                    plan={plan}
                    cadence={cadence}
                    lit={plan.id === lit}
                    onFocus={() => onLight(plan.id)}
                  />
                </LedgerCell>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <EveryPlan />
    </div>
  );
}

function LedgerCell({
  as: Cell = "td",
  scope,
  lit,
  ruled = false,
  className,
  onLight,
  children,
}: {
  as?: "td" | "th";
  scope?: "col";
  lit: boolean;
  ruled?: boolean;
  className?: string;
  onLight: () => void;
  children: ReactNode;
}) {
  return (
    <Cell
      scope={scope}
      className={cn(
        "transition-colors duration-200",
        lit ? "text-brand-ink" : "text-foreground",
        ruled && "border-t",
        ruled && (lit ? "border-brand-ink/15" : "border-border"),
        className
      )}
      onPointerEnter={onLight}
      onClick={onLight}
    >
      {children}
    </Cell>
  );
}

function PocketLedger({ cadence, lit, onLight }: LedgerProps) {
  const plan = LEDGER_PLANS[planIndex(lit)] ?? LEDGER_PLANS[0];
  if (!plan) {
    return null;
  }
  const notes = priceNotes(plan, cadence);

  return (
    <div className="flex flex-col gap-4 md:hidden">
      <Tabs
        variant="pill"
        value={lit}
        onValueChange={(value) => onLight(value as LedgerPlanId)}
      >
        <TabsList>
          {LEDGER_PLANS.map((option) => (
            <TabsTrigger key={option.id} value={option.id}>
              {option.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="bg-background border-border overflow-hidden rounded-3xl border">
        <div className="bg-brand-blue text-brand-ink flex flex-col gap-5 p-6">
          <div>
            <h2 className="text-lg font-medium">{plan.label}</h2>
            <p className="text-sm opacity-70">{plan.audience}</p>
          </div>
          <div>
            <p className="text-6xl leading-none font-medium tracking-tight tabular-nums">
              <NumberFlow
                value={dollars(plan, cadence)}
                format={WHOLE_DOLLARS}
                locales="en-US"
              />
            </p>
            <p className="mt-3 text-sm">{notes.per}</p>
            {notes.saving ? (
              <p className="text-sm opacity-70">{notes.saving}</p>
            ) : null}
          </div>
          <PlanButton plan={plan} cadence={cadence} lit roomy />
        </div>
        <dl>
          {LEDGER_ROWS.map((row) => (
            <div
              key={row.id}
              className="border-border flex items-start justify-between gap-6 border-t px-6 py-4 first:border-t-0"
            >
              <dt className="text-muted-foreground text-sm">{row.label}</dt>
              <dd className="text-right">
                <LedgerMark value={row.value(plan)} />
              </dd>
            </div>
          ))}
        </dl>
        <EveryPlan />
      </div>
    </div>
  );
}

function BillingNotes() {
  return (
    <section
      aria-labelledby="billing-title"
      className="grid gap-x-12 gap-y-8 md:grid-cols-3"
    >
      <h2
        id="billing-title"
        className="text-3xl font-medium tracking-tight text-balance sm:text-4xl"
      >
        How billing works
      </h2>
      <dl className="md:col-span-2">
        {BILLING_NOTES.map((note) => (
          <div
            key={note.term}
            className="border-border grid gap-x-8 gap-y-1 border-t py-5 sm:grid-cols-3"
          >
            <dt className="font-medium">{note.term}</dt>
            <dd className="text-muted-foreground leading-relaxed text-pretty sm:col-span-2">
              {note.detail}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Closing() {
  return (
    <section
      aria-labelledby="closing-title"
      className="border-border flex flex-col items-start gap-8 border-t pt-16"
    >
      <h2
        id="closing-title"
        className="leading-display max-w-3xl text-4xl font-medium tracking-tight text-balance sm:text-5xl lg:text-6xl"
      >
        Start free. It’s encrypted either way.
      </h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to="/" className={PILL_LINK}>
          Open Phemera
        </Link>
        <Link
          to="/security"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2"
        >
          How the encryption works
        </Link>
      </div>
    </section>
  );
}
