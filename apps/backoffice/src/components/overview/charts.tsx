import { Link } from "@tanstack/react-router";

import { Area, AreaChart } from "#/components/charts/area-chart.tsx";
import { BarChart } from "#/components/charts/bar-chart.tsx";
import { BarXAxis } from "#/components/charts/bar-x-axis.tsx";
import { Bar } from "#/components/charts/bar.tsx";
import { Grid } from "#/components/charts/grid.tsx";
import { RingCenter } from "#/components/charts/ring-center.tsx";
import { RingChart } from "#/components/charts/ring-chart.tsx";
import { Ring } from "#/components/charts/ring.tsx";
import { ChartTooltip } from "#/components/charts/tooltip/index.ts";
import { XAxis } from "#/components/charts/x-axis.tsx";
import { planColors } from "#/components/plan-badge.tsx";
import type { Overview } from "#/lib/backoffice.ts";
import { formatCount, formatMoney, planLabels, share } from "#/lib/format.ts";
import type { GrowthPoint, SeriesBar, UsagePoint } from "#/lib/overview.ts";

export const seriesColors = {
  accounts: "var(--series-blue)",
  signups: "var(--series-aqua)",
  paid: "var(--series-violet)",
  active: "var(--series-yellow)",
  recurring: "var(--series-green)",
  revenue: "var(--series-orange)",
  lifetime: "var(--series-magenta)",
  sends: "var(--series-blue)",
  views: "var(--series-orange)",
  links: "var(--series-aqua)",
} as const;

interface SeriesKey {
  key: string;
  label: string;
  color: string;
}

const rowsFor =
  (keys: SeriesKey[], format: (value: number) => string = formatCount) =>
  (point: Record<string, unknown>) =>
    keys.map(({ key, label, color }) => ({
      color,
      label,
      value: format(Number(point[key] ?? 0)),
    }));

function SeriesLegend({ series }: { series: SeriesKey[] }) {
  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {series.map(({ key, label, color }) => (
        <li className="flex items-center gap-1.5" key={key}>
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full bg-(--swatch)"
            style={{ "--swatch": color }}
          />
          {label}
        </li>
      ))}
    </ul>
  );
}

type ChartData = Record<string, unknown>[];

const growthRows = rowsFor([
  { key: "accounts", label: "Accounts", color: seriesColors.accounts },
]);

export function GrowthChart({
  points,
  loading = false,
}: {
  points: GrowthPoint[];
  loading?: boolean;
}) {
  return (
    <AreaChart
      aspectRatio="2 / 1"
      data={points as unknown as ChartData}
      margin={{ top: 16, right: 12, bottom: 32, left: 12 }}
      status={loading ? "loading" : "ready"}
      xDataKey="date"
    >
      <Grid horizontal numTicksRows={4} />
      <Area
        dataKey="accounts"
        fill={seriesColors.accounts}
        fillOpacity={0.25}
        stroke={seriesColors.accounts}
      />
      <XAxis numTicks={6} />
      <ChartTooltip rows={growthRows} />
    </AreaChart>
  );
}

const signupRows = rowsFor([
  { key: "signups", label: "New accounts", color: seriesColors.signups },
]);

const revenueRows = rowsFor(
  [{ key: "revenue", label: "Collected", color: seriesColors.revenue }],
  (dollars) => formatMoney(Math.round(dollars * 100))
);

export function BucketBars({
  bars,
  metric,
  loading = false,
}: {
  bars: SeriesBar[];
  metric: "signups" | "revenue";
  loading?: boolean;
}) {
  return (
    <BarChart
      aspectRatio="5 / 2"
      barGap={0.25}
      data={bars as unknown as ChartData}
      margin={{ top: 16, right: 8, bottom: 32, left: 8 }}
      status={loading ? "loading" : "ready"}
    >
      <Grid horizontal numTicksRows={3} />
      <Bar dataKey={metric} fill={seriesColors[metric]} lineCap={3} />
      <BarXAxis maxLabels={6} />
      <ChartTooltip
        rows={metric === "signups" ? signupRows : revenueRows}
        showDatePill={false}
      />
    </BarChart>
  );
}

const usageSeries: SeriesKey[] = [
  { key: "sends", label: "Nearby sends", color: seriesColors.sends },
  { key: "views", label: "Link views", color: seriesColors.views },
  { key: "links", label: "Links created", color: seriesColors.links },
];

const usageRows = rowsFor(usageSeries);

export function UsageChart({ points }: { points: UsagePoint[] }) {
  return (
    <div className="flex flex-col gap-3">
      <SeriesLegend series={usageSeries} />
      <AreaChart
        aspectRatio="3 / 1"
        data={points as unknown as ChartData}
        margin={{ top: 16, right: 12, bottom: 32, left: 12 }}
        xDataKey="date"
      >
        <Grid horizontal numTicksRows={3} />
        <Area
          dataKey="sends"
          fill={seriesColors.sends}
          fillOpacity={0.25}
          stroke={seriesColors.sends}
        />
        <Area
          dataKey="views"
          fill={seriesColors.views}
          fillOpacity={0.2}
          stroke={seriesColors.views}
        />
        <Area
          dataKey="links"
          fill={seriesColors.links}
          fillOpacity={0}
          stroke={seriesColors.links}
          strokeWidth={1.5}
        />
        <XAxis numTicks={6} />
        <ChartTooltip rows={usageRows} />
      </AreaChart>
    </div>
  );
}

export function PlanRing({ byPlan }: { byPlan: Overview["users"]["by_plan"] }) {
  const total = byPlan.reduce((sum, { count }) => sum + count, 0);
  const max = Math.max(1, ...byPlan.map(({ count }) => count));
  const data = byPlan.map(({ plan, count }) => ({
    label: planLabels[plan],
    value: count,
    maxValue: max,
    color: planColors[plan],
  }));
  return (
    <div className="flex flex-col items-center gap-4">
      <RingChart
        baseInnerRadius={36}
        className="aspect-square w-full max-w-56"
        data={data}
        ringGap={5}
        strokeWidth={9}
      >
        {data.map((ring, index) => (
          <Ring color={ring.color} index={index} key={ring.label} />
        ))}
        <RingCenter defaultLabel="Accounts" />
      </RingChart>
      <ul className="flex w-full flex-col gap-1">
        {byPlan.map(({ plan, count }) => (
          <li key={plan}>
            <Link
              className="hover:bg-muted/60 focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3"
              search={{ plan }}
              to="/accounts"
            >
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full bg-(--swatch)"
                style={{ "--swatch": planColors[plan] }}
              />
              <span className="flex-1">{planLabels[plan]}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {share(count, total)}%
              </span>
              <span className="w-12 text-right tabular-nums">
                {formatCount(count)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
