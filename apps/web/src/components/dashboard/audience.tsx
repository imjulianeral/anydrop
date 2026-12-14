import type { ReactNode } from "react";

import { Panel, TrendBadge } from "#/components/dashboard/cards.tsx";
import { kindColors } from "#/components/dashboard/charts.tsx";
import type { ShortLink } from "#/lib/api.ts";
import {
  channelLabels,
  channelShares,
  countryFlag,
  countryName,
  hourGrid,
  peakHour,
  shares,
  topLinks,
} from "#/lib/audience.ts";
import type { Audience, Channel, Share } from "#/lib/audience.ts";
import { trend, weekdayNames } from "#/lib/dashboard.ts";
import type { KindFilter } from "#/lib/dashboard.ts";
import { linkPageUrl } from "#/lib/link-keys.ts";
import { linkLabel } from "#/lib/link-label.ts";
import { cn } from "#/lib/utils.ts";

const number = new Intl.NumberFormat();

export const channelColors: Record<Channel, string> = {
  social: "var(--series-violet)",
  search: "var(--series-blue)",
  email: "var(--series-orange)",
  messaging: "var(--series-green)",
  referral: "var(--series-aqua)",
  direct: "var(--series-yellow)",
};

const deviceLabels: Record<string, string> = {
  mobile: "Mobile",
  desktop: "Desktop",
  tablet: "Tablet",
};

const sourceLabel = (source: string) =>
  source === "direct" ? "Direct or unknown" : source;

function NoOpens({ children }: { children?: ReactNode }) {
  return (
    <p className="text-muted-foreground py-6 text-center text-sm">
      {children ?? "No opens in this period yet."}
    </p>
  );
}

function ShareList({
  items,
  color,
  limit = 6,
}: {
  items: (Share & { label?: ReactNode })[];
  color: string;
  limit?: number;
}) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.slice(0, limit).map((item) => (
        <li className="flex flex-col gap-1" key={item.value}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{item.label ?? item.value}</span>
            <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
              {number.format(item.count)}
              <span className="ml-1.5 inline-block w-9 text-right">
                {item.percent}%
              </span>
            </span>
          </div>
          <div
            aria-hidden="true"
            className="bg-foreground/[0.05] h-1.5 overflow-hidden rounded-full"
          >
            <div
              className="h-full w-(--share) rounded-full bg-(--bar)"
              style={{
                "--bar": color,
                "--share": `${Math.max(item.percent, 2)}%`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SourcesPanel({
  audience,
  kind,
  note,
}: {
  audience: Audience;
  kind: KindFilter;
  note: string;
}) {
  const sources = shares(audience.breakdown, kind, "source");
  const channels = channelShares(sources);
  return (
    <Panel
      className="lg:col-span-2"
      description={`Where people opened your links from. ${note}`}
      title="Traffic sources"
    >
      {sources.length === 0 ? (
        <NoOpens />
      ) : (
        <>
          <div
            aria-hidden="true"
            className="flex h-3 gap-0.5 overflow-hidden rounded-full"
          >
            {channels.map((channel) => (
              <div
                className="h-full w-(--share) bg-(--segment) first:rounded-l-full last:rounded-r-full"
                key={channel.value}
                style={{
                  "--segment": channelColors[channel.value as Channel],
                  "--share": `${Math.max(channel.percent, 1)}%`,
                }}
              />
            ))}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {channels.map((channel) => (
              <li
                className="bg-foreground/[0.03] flex min-w-0 flex-col gap-0.5 rounded-2xl px-3 py-2"
                key={channel.value}
              >
                <span className="text-muted-foreground flex items-center gap-1.5 truncate text-xs">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full bg-(--swatch)"
                    style={{
                      "--swatch": channelColors[channel.value as Channel],
                    }}
                  />
                  {channelLabels[channel.value as Channel]}
                </span>
                <span className="font-heading text-base tabular-nums">
                  {channel.percent}%
                  <span className="text-muted-foreground ml-1.5 text-xs">
                    {number.format(channel.count)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <ShareList
            color="var(--series-violet)"
            items={sources.map((source) => ({
              ...source,
              label: sourceLabel(source.value),
            }))}
          />
        </>
      )}
    </Panel>
  );
}

export function VisitorDevicesPanel({
  audience,
  kind,
  note,
}: {
  audience: Audience;
  kind: KindFilter;
  note: string;
}) {
  const devices = shares(audience.breakdown, kind, "device");
  const systems = shares(audience.breakdown, kind, "os");
  return (
    <Panel description={`What people opened them on. ${note}`} title="Devices">
      {devices.length === 0 ? (
        <NoOpens />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {["mobile", "desktop", "tablet"].map((device) => (
              <div
                className="bg-foreground/[0.03] flex min-w-0 flex-col gap-0.5 rounded-2xl px-3 py-2"
                key={device}
              >
                <span className="text-muted-foreground truncate text-xs">
                  {deviceLabels[device]}
                </span>
                <span className="font-heading text-base tabular-nums">
                  {devices.find((item) => item.value === device)?.percent ?? 0}%
                </span>
              </div>
            ))}
          </div>
          <ShareList color="var(--series-blue)" items={systems} />
        </>
      )}
    </Panel>
  );
}

export function LocationsPanel({
  audience,
  kind,
  note,
}: {
  audience: Audience;
  kind: KindFilter;
  note: string;
}) {
  const countries = shares(audience.breakdown, kind, "country");
  return (
    <Panel
      description={`Countries, from the visitor's network. ${note}`}
      title="Locations"
    >
      {countries.length === 0 ? (
        <NoOpens />
      ) : (
        <ShareList
          color="var(--series-aqua)"
          items={countries.map((country) => ({
            ...country,
            label: <CountryLabel code={country.value} />,
          }))}
          limit={8}
        />
      )}
    </Panel>
  );
}

function CountryLabel({ code }: { code: string }) {
  return (
    <>
      <span aria-hidden="true" className="mr-2">
        {countryFlag(code)}
      </span>
      {countryName(code)}
    </>
  );
}

export function CampaignsPanel({
  audience,
  kind,
  note,
}: {
  audience: Audience;
  kind: KindFilter;
  note: string;
}) {
  const campaigns = shares(audience.breakdown, kind, "campaign");
  return (
    <Panel description={`Opens by utm_campaign tag. ${note}`} title="Campaigns">
      {campaigns.length === 0 ? (
        <NoOpens>
          Add <code className="text-foreground">?utm_campaign=spring</code> to a
          short link to compare campaigns, and{" "}
          <code className="text-foreground">utm_source=newsletter</code> to name
          where you posted it.
        </NoOpens>
      ) : (
        <ShareList color="var(--series-orange)" items={campaigns} limit={8} />
      )}
    </Panel>
  );
}

const hourLabel = new Intl.DateTimeFormat(undefined, { hour: "numeric" });

const formatHour = (hour: number) =>
  hourLabel.format(new Date(2000, 0, 1, hour));

const fullWeekdays = [
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
  "Sundays",
];

const LABELLED_HOURS = new Set([0, 6, 12, 18]);

export function BestTimePanel({
  audience,
  kind,
  note,
}: {
  audience: Audience;
  kind: KindFilter;
  note: string;
}) {
  const { grid, max } = hourGrid(shares(audience.breakdown, kind, "hour"));
  const peak = peakHour(grid);
  const summary = peak
    ? `Most opens on ${fullWeekdays[peak.day]} around ${formatHour(peak.hour)}.`
    : "When your links get opened, in your time zone.";
  return (
    <Panel
      className="lg:col-span-2"
      description={`${summary} ${note}`}
      title="Best time to share"
    >
      {peak ? (
        <div className="-mx-1 overflow-x-auto px-1">
          <div
            aria-hidden="true"
            className="grid min-w-88 grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-0.5"
          >
            {grid.map((hours, day) => (
              <HourRow
                day={day}
                hours={hours}
                key={weekdayNames[day]}
                max={max}
              />
            ))}
            <span />
            {grid[0].map((_count, hour) => (
              <span
                aria-hidden="true"
                className="text-muted-foreground text-3xs overflow-visible whitespace-nowrap"
                // oxlint-disable-next-line react/no-array-index-key -- The 24 hours are fixed positions.
                key={hour}
              >
                {LABELLED_HOURS.has(hour) ? formatHour(hour) : ""}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <NoOpens />
      )}
    </Panel>
  );
}

function HourRow({
  day,
  hours,
  max,
}: {
  day: number;
  hours: number[];
  max: number;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        className="text-muted-foreground self-center text-xs"
      >
        {weekdayNames[day]}
      </span>
      {hours.map((count, hour) => (
        <span
          aria-hidden="true"
          className={cn(
            "aspect-square rounded-xs",
            count === 0
              ? "bg-foreground/[0.05]"
              : "bg-series-blue opacity-(--heat)"
          )}
          // oxlint-disable-next-line react/no-array-index-key -- The 24 hours are fixed positions.
          key={hour}
          style={
            count > 0 ? { "--heat": 0.2 + (count / max) * 0.8 } : undefined
          }
          title={`${weekdayNames[day]} ${formatHour(hour)}: ${number.format(count)} opens`}
        />
      ))}
    </>
  );
}

export function TopLinksPanel({
  audience,
  links,
  kind,
  note,
  showTrend,
  onOpen,
}: {
  audience: Audience;
  links: ShortLink[];
  kind: KindFilter;
  note: string;
  showTrend: boolean;
  onOpen: (link: ShortLink) => void;
}) {
  const top = topLinks(audience.links, links, kind);
  return (
    <Panel
      className="lg:col-span-2"
      description={`Most opened by people, with bots and previews left out. ${note}`}
      title="Top links"
    >
      {top.length === 0 ? (
        <NoOpens />
      ) : (
        <ol className="flex flex-col gap-1">
          <li
            aria-hidden="true"
            className="text-muted-foreground grid grid-cols-[1.5rem_1fr_4rem_4rem] gap-3 px-2 text-xs sm:grid-cols-[1.5rem_1fr_4rem_4rem_4.5rem]"
          >
            <span>#</span>
            <span>Link</span>
            <span className="text-right">Opens</span>
            <span className="text-right">Visitors</span>
            <span className="hidden text-right sm:block">Change</span>
          </li>
          {top.map((row, index) => {
            const label = row.link ? linkLabel(row.link) : "Expired link";
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className="text-muted-foreground tabular-nums"
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-(--swatch)"
                      style={{ "--swatch": kindColors[row.kind] }}
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  <span className="text-muted-foreground truncate font-mono text-xs">
                    {row.link ? linkPageUrl(row.code, row.link.host) : row.code}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  {number.format(row.opens)}
                  <span className="sr-only"> opens</span>
                </span>
                <span className="text-muted-foreground text-right tabular-nums">
                  {number.format(row.visitors)}
                  <span className="sr-only"> unique visitors</span>
                </span>
                <span className="hidden justify-end sm:flex">
                  {showTrend ? (
                    <TrendBadge trend={trend(row.opens, row.previous_opens)} />
                  ) : null}
                </span>
              </>
            );
            const rowClass =
              "grid w-full grid-cols-[1.5rem_1fr_4rem_4rem] items-center gap-3 rounded-xl px-2 py-2 text-left text-sm sm:grid-cols-[1.5rem_1fr_4rem_4rem_4.5rem]";
            const { link } = row;
            return (
              <li key={row.code}>
                {link ? (
                  <button
                    className={cn(
                      rowClass,
                      "hover:bg-muted/60 focus-visible:ring-ring/50 cursor-pointer transition-colors focus-visible:ring-3 focus-visible:outline-none"
                    )}
                    type="button"
                    onClick={() => onOpen(link)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={rowClass}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
