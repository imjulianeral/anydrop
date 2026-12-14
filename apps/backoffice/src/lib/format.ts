import type { PlanId } from "#/lib/backoffice.ts";

export const planLabels: Record<PlanId, string> = {
  free: "Free",
  pro: "Pro",
  team: "Team",
  multi_team: "Multi Team",
  enterprise: "Enterprise",
};

const LOCALE = "en-US";
const whole = new Intl.NumberFormat(LOCALE);
const short = new Intl.NumberFormat(LOCALE, {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatCount = (value: number) => whole.format(value);

export const formatCompact = (value: number) => short.format(value);

export const formatMoney = (cents: number) =>
  new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);

export const moneyFlowFormat = {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
} as const;

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const;

export const formatBytes = (bytes: number) => {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${BYTE_UNITS[unit]}`;
};

export const share = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : 0;

const day = new Intl.DateTimeFormat(LOCALE, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const time = new Intl.DateTimeFormat(LOCALE, {
  hour: "numeric",
  minute: "2-digit",
});

export const formatDay = (iso: string) => day.format(new Date(iso));

export const formatTime = (iso: string) => time.format(new Date(iso));

const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

const STEPS = [
  { unit: "year", seconds: 365 * 86_400 },
  { unit: "month", seconds: 30 * 86_400 },
  { unit: "day", seconds: 86_400 },
  { unit: "hour", seconds: 3600 },
  { unit: "minute", seconds: 60 },
] as const;

export const formatAgo = (iso: string, now = Date.now()) => {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const step = STEPS.find(({ seconds: size }) => Math.abs(seconds) >= size);
  return step
    ? relative.format(Math.trunc(seconds / step.seconds), step.unit)
    : "just now";
};
