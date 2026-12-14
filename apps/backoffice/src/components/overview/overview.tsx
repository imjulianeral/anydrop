import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Banknote,
  CreditCard,
  Info,
  Landmark,
  RefreshCw,
  Repeat,
  UserPlus,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  Figure,
  PageHeader,
  Panel,
  StatCard,
  TrendBadge,
} from "#/components/cards.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/motion/tabs.tsx";
import {
  BucketBars,
  GrowthChart,
  PlanRing,
  UsageChart,
  seriesColors,
} from "#/components/overview/charts.tsx";
import { PlanBadge } from "#/components/plan-badge.tsx";
import { OVERVIEW_RANGES } from "#/lib/backoffice.ts";
import type { Overview, OverviewRange } from "#/lib/backoffice.ts";
import {
  formatAgo,
  formatBytes,
  formatCount,
  formatDay,
  formatMoney,
  formatTime,
  moneyFlowFormat,
  share,
} from "#/lib/format.ts";
import {
  bucketFor,
  growthPoints,
  rangeLabels,
  toBars,
  trend,
  usagePoints,
} from "#/lib/overview.ts";
import { cn } from "#/lib/utils.ts";

const ICON_BUTTON = "w-10 px-0";

const TITLE = "Overview";
const DESCRIPTION = "Accounts, plans and revenue across Phemera.";

interface RangeControls {
  range: OverviewRange;
  onRangeChange: (range: OverviewRange) => void;
}

function RangeTabs({ range, onRangeChange }: RangeControls) {
  return (
    <Tabs
      className="max-w-full min-w-0"
      value={String(range)}
      onValueChange={(value) => onRangeChange(Number(value) as OverviewRange)}
    >
      <TabsList aria-label="Time range">
        {OVERVIEW_RANGES.map((days) => (
          <TabsTrigger key={days} value={String(days)}>
            {rangeLabels[days]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function OverviewPage({
  data,
  range,
  refreshing,
  onRangeChange,
  onRefresh,
}: RangeControls & {
  data: Overview;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const bucket = bucketFor(data.days);
  const bars = toBars(data.series, bucket);
  const span = `the last ${rangeLabels[data.days]}`;

  return (
    <>
      <PageHeader description={DESCRIPTION} title={TITLE}>
        <span className="text-muted-foreground text-xs">
          Updated {formatTime(data.generated_at)}
        </span>
        <RangeTabs range={range} onRangeChange={onRangeChange} />
        <Button
          aria-label="Refresh"
          className={ICON_BUTTON}
          disabled={refreshing}
          variant="outline"
          onClick={onRefresh}
        >
          <RefreshCw
            aria-hidden="true"
            className={cn("size-4", refreshing && "animate-spin")}
          />
        </Button>
      </PageHeader>

      <Headlines data={data} span={span} />

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          description={`Every account that exists today, over ${span}.`}
          title="Accounts"
        >
          <GrowthChart points={growthPoints(data.series, data.users.total)} />
          <div className="grid grid-cols-3 gap-2">
            <Figure
              color={seriesColors.accounts}
              label="Today"
              value={formatCount(data.users.total)}
            />
            <Figure
              hint={`A day, over ${span}`}
              label="Joining"
              value={(data.users.new / data.days).toFixed(1)}
            />
            <Figure
              hint="Of all accounts"
              label="On a paid plan"
              value={`${share(data.users.paid, data.users.total)}%`}
            />
          </div>
        </Panel>
        <Panel description="Accounts on each plan." title="Plans">
          <PlanRing byPlan={data.users.by_plan} />
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel
          description={`New accounts per ${bucket}, and the ways accounts can sign in.`}
          title="Sign-ups"
        >
          <BucketBars bars={bars} metric="signups" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Figure
              label="Passkey"
              value={formatCount(data.users.sign_in.passkey)}
            />
            <Figure
              label="Google"
              value={formatCount(data.users.sign_in.google)}
            />
            <Figure
              label="GitHub"
              value={formatCount(data.users.sign_in.github)}
            />
            <Figure
              label="Password"
              value={formatCount(data.users.sign_in.email)}
            />
          </div>
        </Panel>
        <RevenuePanel bars={bars} bucket={bucket} data={data} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <RecurringPanel data={data} />
        <UsagePanel data={data} span={span} />
      </div>

      <Panel description="What Phemera holds at this moment." title="Right now">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Figure
            hint={`${formatCount(data.activity.devices.active)} seen in ${span}`}
            label="Devices"
            value={formatCount(data.activity.devices.total)}
          />
          <Figure
            hint="Kept on an account"
            label="Saved devices"
            value={formatCount(data.activity.devices.saved)}
          />
          <Figure
            hint={`${formatCount(data.activity.team_members)} members`}
            label="Teams"
            value={formatCount(data.activity.teams)}
          />
          <Figure
            hint="Connected by teams"
            label="Custom domains"
            value={formatCount(data.activity.custom_domains)}
          />
          <Figure
            hint="Not yet expired"
            label="Live links"
            value={formatCount(data.activity.live_links)}
          />
          <Figure
            hint="Encrypted files"
            label="Stored"
            value={formatBytes(data.activity.live_storage_bytes)}
          />
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel
          action={
            <Link
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex items-center gap-1 rounded-lg text-xs outline-none focus-visible:ring-3"
              to="/accounts"
            >
              All accounts
              <ArrowRight aria-hidden="true" className="size-3" />
            </Link>
          }
          title="Latest sign-ups"
        >
          <Rows empty="Nobody has signed up yet.">
            {data.recent_signups.map((account) => (
              <Row
                detail={account.email ?? "No email address"}
                key={account.id}
                name={account.name}
              >
                <PlanBadge plan={account.plan} />
                <span className="text-muted-foreground w-24 text-right text-xs">
                  {formatAgo(account.created_at)}
                </span>
              </Row>
            ))}
          </Rows>
        </Panel>
        <Panel title="Latest payments">
          <Rows
            empty={
              data.revenue.collecting
                ? "No payments yet."
                : "No payments: billing runs without Creem on this server."
            }
          >
            {data.recent_payments.map((payment) => (
              <Row
                detail={payment.email ?? formatDay(payment.paid_at)}
                key={payment.id}
                name={payment.name ?? "Deleted account"}
              >
                {payment.plan ? <PlanBadge plan={payment.plan} /> : null}
                <span className="w-24 text-right text-sm font-medium tabular-nums">
                  {formatMoney(payment.amount_cents)}
                </span>
                <span className="text-muted-foreground hidden w-24 text-right text-xs sm:inline">
                  {formatAgo(payment.paid_at)}
                </span>
              </Row>
            ))}
          </Rows>
        </Panel>
      </div>
    </>
  );
}

function Headlines({ data, span }: { data: Overview; span: string }) {
  const { users, revenue, subscriptions } = data;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        color={seriesColors.accounts}
        hint={`${formatCount(users.new)} joined in ${span}`}
        icon={Users}
        label="Accounts"
        value={users.total}
      />
      <StatCard
        color={seriesColors.signups}
        hint={`In ${span}`}
        icon={UserPlus}
        label="New accounts"
        trend={trend(users.new, users.new_previous)}
        value={users.new}
      />
      <StatCard
        color={seriesColors.paid}
        hint={`${share(users.paid, users.total)}% of accounts`}
        icon={BadgeCheck}
        label="Paid accounts"
        value={users.paid}
      />
      <StatCard
        color={seriesColors.active}
        hint={`Seen in ${span}`}
        icon={Activity}
        label="Active accounts"
        value={users.active}
      />
      <StatCard
        color={seriesColors.recurring}
        format={moneyFlowFormat}
        hint={`A month, or ${formatMoney(revenue.arr_cents)} a year`}
        icon={Repeat}
        label="Recurring revenue"
        value={revenue.mrr_cents / 100}
      />
      <StatCard
        color={seriesColors.revenue}
        format={moneyFlowFormat}
        hint={`Collected in ${span}`}
        icon={Banknote}
        label="Revenue"
        trend={trend(revenue.period_cents, revenue.previous_cents)}
        value={revenue.period_cents / 100}
      />
      <StatCard
        color={seriesColors.lifetime}
        format={moneyFlowFormat}
        hint={`${formatCount(revenue.payments)} payments, all time`}
        icon={Landmark}
        label="Total revenue"
        value={revenue.total_cents / 100}
      />
      <StatCard
        color={seriesColors.paid}
        hint={`${formatCount(subscriptions.canceling)} canceling, ${formatCount(subscriptions.past_due)} past due`}
        icon={CreditCard}
        label="Subscriptions"
        value={subscriptions.active}
      />
    </div>
  );
}

function RevenuePanel({
  data,
  bars,
  bucket,
}: {
  data: Overview;
  bars: ReturnType<typeof toBars>;
  bucket: string;
}) {
  const { revenue } = data;
  return (
    <Panel
      action={
        <TrendBadge
          trend={trend(revenue.period_cents, revenue.previous_cents)}
        />
      }
      description={`Paid invoices per ${bucket}.`}
      title="Revenue collected"
    >
      <BucketBars bars={bars} metric="revenue" />
      {revenue.collecting ? null : (
        <p className="text-muted-foreground flex items-start gap-2 text-xs">
          <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Billing runs without Creem on this server: plans are granted directly,
          so no payments are recorded.
        </p>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Figure
          color={seriesColors.revenue}
          label="This range"
          value={formatMoney(revenue.period_cents)}
        />
        <Figure
          label="Range before"
          value={formatMoney(revenue.previous_cents)}
        />
        <Figure label="All time" value={formatMoney(revenue.total_cents)} />
      </div>
    </Panel>
  );
}

function RecurringPanel({ data }: { data: Overview }) {
  const { subscriptions, revenue } = data;
  return (
    <Panel
      description="Live subscriptions at list price."
      title="Recurring revenue"
    >
      <ul className="flex flex-col gap-1">
        {subscriptions.by_plan.map(({ plan, count, mrr_cents }) => (
          <li
            className="flex items-center gap-2 px-2 py-1.5 text-sm"
            key={plan}
          >
            <PlanBadge plan={plan} />
            <span className="text-muted-foreground flex-1 truncate text-xs">
              {formatCount(count)} {count === 1 ? "subscriber" : "subscribers"}
            </span>
            <span className="tabular-nums">{formatMoney(mrr_cents)}</span>
          </li>
        ))}
        <li className="border-border/70 mt-1 flex items-center gap-2 border-t px-2 pt-3 text-sm font-medium">
          <span className="flex-1">A month</span>
          <span className="tabular-nums">{formatMoney(revenue.mrr_cents)}</span>
        </li>
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <Figure label="Monthly" value={formatCount(subscriptions.monthly)} />
        <Figure label="Yearly" value={formatCount(subscriptions.yearly)} />
        <Figure
          hint="End with their period"
          label="Canceling"
          value={formatCount(subscriptions.canceling)}
        />
        <Figure
          hint="Card being retried"
          label="Past due"
          value={formatCount(subscriptions.past_due)}
        />
      </div>
      <p className="text-muted-foreground text-xs">
        A yearly plan counts a twelfth each month. Discounts and enterprise
        contracts, which are billed outside Creem, aren’t included.
      </p>
    </Panel>
  );
}

function UsagePanel({ data, span }: { data: Overview; span: string }) {
  const { current, previous } = data.activity;
  return (
    <Panel
      className="lg:col-span-2"
      description={`How much was shared in ${span}. Counts only: what people share is encrypted.`}
      title="Product use"
    >
      <UsageChart points={usagePoints(data.series)} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <UsageFigure
          before={previous.sends}
          color={seriesColors.sends}
          label="Nearby sends"
          now={current.sends}
        />
        <UsageFigure
          before={previous.views}
          color={seriesColors.views}
          label="Link views"
          now={current.views}
        />
        <UsageFigure
          before={previous.links_created}
          color={seriesColors.links}
          label="Links created"
          now={current.links_created}
        />
        <UsageFigure
          before={previous.downloads}
          label="Downloads"
          now={current.downloads}
        />
        <Figure
          hint="Between nearby devices"
          label="Data sent"
          value={formatBytes(current.bytes_sent)}
        />
        <Figure
          hint="Uploads and URLs refused"
          label="Blocked"
          value={formatCount(data.activity.blocked)}
        />
      </div>
    </Panel>
  );
}

function UsageFigure({
  label,
  now,
  before,
  color,
}: {
  label: string;
  now: number;
  before: number;
  color?: string;
}) {
  return (
    <div className="bg-foreground/3 flex min-w-0 flex-col gap-1 rounded-2xl p-3">
      <span className="text-muted-foreground flex items-center gap-1.5 truncate text-xs">
        {color ? (
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full bg-(--swatch)"
            style={{ "--swatch": color }}
          />
        ) : null}
        {label}
      </span>
      <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="font-heading text-lg tabular-nums">
          {formatCount(now)}
        </span>
        <TrendBadge trend={trend(now, before)} />
      </span>
    </div>
  );
}

function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  if (children.length === 0) {
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">{empty}</p>
    );
  }
  return (
    <ul className="divide-border/70 flex flex-col divide-y">{children}</ul>
  );
}

function Row({
  name,
  detail,
  children,
}: {
  name: string;
  detail: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="text-muted-foreground truncate text-xs">{detail}</span>
      </div>
      {children}
    </li>
  );
}

export function OverviewSkeleton() {
  return (
    <>
      <PageHeader description={DESCRIPTION} title={TITLE} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {skeletonCards.map(({ label, icon, color }) => (
          <StatCard
            color={color}
            icon={icon}
            key={label}
            label={label}
            value={null}
          />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Accounts">
          <GrowthChart loading points={[]} />
        </Panel>
        <Panel title="Sign-ups">
          <BucketBars bars={[]} loading metric="signups" />
        </Panel>
      </div>
    </>
  );
}

const skeletonCards = [
  { label: "Accounts", icon: Users, color: seriesColors.accounts },
  { label: "New accounts", icon: UserPlus, color: seriesColors.signups },
  { label: "Paid accounts", icon: BadgeCheck, color: seriesColors.paid },
  { label: "Active accounts", icon: Activity, color: seriesColors.active },
  { label: "Recurring revenue", icon: Repeat, color: seriesColors.recurring },
  { label: "Revenue", icon: Banknote, color: seriesColors.revenue },
  { label: "Total revenue", icon: Landmark, color: seriesColors.lifetime },
  { label: "Subscriptions", icon: CreditCard, color: seriesColors.paid },
];
