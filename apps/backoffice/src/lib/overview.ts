import type { OverviewRange, SeriesDay } from "#/lib/backoffice.ts";

export interface Trend {
  direction: "up" | "down" | "flat";
  percent: number | null;
}

export const trend = (current: number, previous: number): Trend => {
  if (current === previous) {
    return { direction: "flat", percent: previous === 0 ? null : 0 };
  }
  const direction = current > previous ? "up" : "down";
  if (previous === 0) {
    return { direction, percent: null };
  }
  return {
    direction,
    percent: Math.round((Math.abs(current - previous) / previous) * 100),
  };
};

export type Bucket = "day" | "week" | "month";

export const bucketFor = (days: OverviewRange): Bucket => {
  if (days <= 31) {
    return "day";
  }
  return days <= 90 ? "week" : "month";
};

export const rangeLabels: Record<OverviewRange, string> = {
  7: "7 days",
  30: "30 days",
  90: "90 days",
  365: "12 months",
};

const atNoon = (date: string) => new Date(`${date}T12:00:00Z`);

const dayLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

const monthLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  year: "2-digit",
});

const WEEK = 7;

const groupDays = (series: SeriesDay[], bucket: Bucket): SeriesDay[][] => {
  if (bucket === "day") {
    return series.map((day) => [day]);
  }
  if (bucket === "week") {
    const weeks: SeriesDay[][] = [];
    for (let index = 0; index < series.length; index += WEEK) {
      weeks.push(series.slice(index, index + WEEK));
    }
    return weeks;
  }
  const months = new Map<string, SeriesDay[]>();
  for (const day of series) {
    const month = day.date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), day]);
  }
  return [...months.values()];
};

export interface SeriesBar {
  name: string;
  signups: number;
  revenue: number;
}

export const toBars = (series: SeriesDay[], bucket: Bucket): SeriesBar[] =>
  groupDays(series, bucket).map((days) => {
    const first = atNoon(days[0].date);
    let signups = 0;
    let cents = 0;
    for (const day of days) {
      signups += day.signups;
      cents += day.revenue_cents;
    }
    return {
      name:
        bucket === "month" ? monthLabel.format(first) : dayLabel.format(first),
      signups,
      revenue: cents / 100,
    };
  });

export interface GrowthPoint {
  date: Date;
  accounts: number;
}

export const growthPoints = (
  series: SeriesDay[],
  total: number
): GrowthPoint[] => {
  let accounts = total;
  for (const day of series) {
    accounts -= day.signups;
  }
  return series.map((day) => {
    accounts += day.signups;
    return { date: atNoon(day.date), accounts };
  });
};

export interface UsagePoint {
  date: Date;
  sends: number;
  links: number;
  views: number;
}

export const usagePoints = (series: SeriesDay[]): UsagePoint[] =>
  series.map((day) => ({
    date: atNoon(day.date),
    sends: day.sends,
    links: day.links_created,
    views: day.views,
  }));
