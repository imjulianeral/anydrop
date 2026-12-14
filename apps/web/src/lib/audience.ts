import type { ShortLink } from "#/lib/api.ts";

type LinkKind = ShortLink["kind"];
type KindFilter = LinkKind | "all";

export interface AudienceDay {
  day: string;
  kind: LinkKind;
  opens: number;
  bots: number;
  visitors: number;
}

export type AudienceDimension =
  | "country"
  | "device"
  | "os"
  | "source"
  | "campaign"
  | "hour";

export interface AudienceCount {
  kind: LinkKind;
  dimension: AudienceDimension;
  value: string;
  count: number;
}

export interface AudienceLink {
  code: string;
  kind: LinkKind;
  opens: number;
  visitors: number;
  previous_opens: number;
}

export interface Audience {
  daily: AudienceDay[];
  breakdown: AudienceCount[];
  links: AudienceLink[];
}

export interface AudienceTotals {
  opens: number;
  bots: number;
  visitors: number;
}

interface Range {
  start: string;
  end: string;
}

const byKind = <T extends { kind: LinkKind }>(rows: T[], kind: KindFilter) =>
  kind === "all" ? rows : rows.filter((row) => row.kind === kind);

export const audienceTotals = (
  daily: AudienceDay[],
  kind: KindFilter,
  range: Range
): AudienceTotals => {
  const totals = { opens: 0, bots: 0, visitors: 0 };
  for (const row of byKind(daily, kind)) {
    if (row.day >= range.start && row.day <= range.end) {
      totals.opens += row.opens;
      totals.bots += row.bots;
      totals.visitors += row.visitors;
    }
  }
  return totals;
};

export interface Share {
  value: string;
  count: number;
  percent: number;
}

const toShares = (counts: Map<string, number>): Share[] => {
  let total = 0;
  for (const count of counts.values()) {
    total += count;
  }
  return [...counts]
    .map(([value, count]) => ({
      value,
      count,
      percent: total === 0 ? 0 : Math.round((count / total) * 100),
    }))
    .toSorted((a, b) => b.count - a.count || a.value.localeCompare(b.value));
};

export const shares = (
  breakdown: AudienceCount[],
  kind: KindFilter,
  dimension: AudienceDimension
): Share[] => {
  const counts = new Map<string, number>();
  for (const row of byKind(breakdown, kind)) {
    if (row.dimension === dimension) {
      counts.set(row.value, (counts.get(row.value) ?? 0) + row.count);
    }
  }
  return toShares(counts);
};

export type Channel =
  | "social"
  | "search"
  | "email"
  | "messaging"
  | "referral"
  | "direct";

export const channelLabels: Record<Channel, string> = {
  social: "Social",
  search: "Search",
  email: "Email",
  messaging: "Messaging",
  referral: "Other sites",
  direct: "Direct",
};

const channelWords: [Channel, Set<string>][] = [
  [
    "email",
    new Set([
      "mail",
      "email",
      "newsletter",
      "gmail",
      "outlook",
      "mailchimp",
      "substack",
      "klaviyo",
    ]),
  ],
  [
    "messaging",
    new Set([
      "whatsapp",
      "telegram",
      "slack",
      "discord",
      "messenger",
      "signal",
      "sms",
      "wechat",
      "line",
    ]),
  ],
  [
    "search",
    new Set([
      "google",
      "bing",
      "duckduckgo",
      "yahoo",
      "baidu",
      "yandex",
      "ecosia",
      "search",
    ]),
  ],
  [
    "social",
    new Set([
      "facebook",
      "fb",
      "instagram",
      "ig",
      "x",
      "twitter",
      "linkedin",
      "tiktok",
      "youtube",
      "reddit",
      "pinterest",
      "threads",
      "snapchat",
      "tumblr",
      "bsky",
      "mastodon",
      "social",
    ]),
  ],
];

const wordSplit = /[.\s_-]+/u;

export const sourceChannel = (source: string): Channel => {
  if (source === "direct") {
    return "direct";
  }
  if (source === "t.me") {
    return "messaging";
  }
  const words = source.toLowerCase().split(wordSplit);
  for (const [channel, names] of channelWords) {
    if (words.some((word) => names.has(word))) {
      return channel;
    }
  }
  return "referral";
};

export const channelShares = (sources: Share[]): Share[] => {
  const counts = new Map<string, number>();
  for (const source of sources) {
    const channel = sourceChannel(source.value);
    counts.set(channel, (counts.get(channel) ?? 0) + source.count);
  }
  return toShares(counts);
};

const WEEK_MINUTES = 7 * 24 * 60;

export const hourGrid = (
  hours: Share[],
  offsetMinutes = new Date().getTimezoneOffset()
): { grid: number[][]; max: number } => {
  const grid = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, () => 0)
  );
  for (const { value, count } of hours) {
    const [weekday, hour] = value.split("-").map(Number);
    if (!(weekday >= 1 && weekday <= 7 && hour >= 0 && hour <= 23)) {
      continue;
    }
    const utc = (weekday - 1) * 1440 + hour * 60;
    const local =
      (((utc - offsetMinutes) % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
    grid[Math.floor(local / 1440)][Math.floor((local % 1440) / 60)] += count;
  }
  return { grid, max: Math.max(0, ...grid.flat()) };
};

export const peakHour = (grid: number[][]) => {
  let best: { day: number; hour: number; count: number } | null = null;
  for (const [day, hours] of grid.entries()) {
    for (const [hour, count] of hours.entries()) {
      if (count > 0 && (!best || count > best.count)) {
        best = { day, hour, count };
      }
    }
  }
  return best;
};

const regionNames =
  typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(undefined, { type: "region" })
    : null;

const twoLetters = /^[A-Z]{2}$/u;

export const countryName = (code: string): string => {
  if (code === "T1") {
    return "Tor network";
  }
  if (code === "XX" || !twoLetters.test(code)) {
    return "Unknown";
  }
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
};

const REGIONAL_INDICATOR_A = 0x1_f1_e6;

export const countryFlag = (code: string): string =>
  twoLetters.test(code) && code !== "XX"
    ? String.fromCodePoint(
        ...[...code].map(
          (letter) => REGIONAL_INDICATOR_A + (letter.codePointAt(0) ?? 65) - 65
        )
      )
    : "";

export interface TopLink extends AudienceLink {
  link: ShortLink | undefined;
}

export const topLinks = (
  audience: AudienceLink[],
  live: ShortLink[],
  kind: KindFilter,
  limit = 8
): TopLink[] => {
  const byCode = new Map(live.map((link) => [link.code, link]));
  return byKind(audience, kind)
    .filter((row) => row.opens > 0)
    .slice(0, limit)
    .map((row) => ({ ...row, link: byCode.get(row.code) }));
};
