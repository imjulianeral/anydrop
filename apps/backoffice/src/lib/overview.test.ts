import { describe, expect, it } from "vitest";

import type { SeriesDay } from "#/lib/backoffice.ts";
import {
  bucketFor,
  growthPoints,
  toBars,
  trend,
  usagePoints,
} from "#/lib/overview.ts";

const DAY_MS = 86_400_000;

const daysEndingOnWithRisingSignups = (count: number, last = "2026-10-11") =>
  Array.from(
    { length: count },
    (_unused, index) =>
      ({
        date: new Date(Date.parse(last) - (count - 1 - index) * DAY_MS)
          .toISOString()
          .slice(0, 10),
        signups: index + 1,
        revenue_cents: 250,
        sends: 3,
        links_created: 2,
        views: 5,
      }) satisfies SeriesDay
  );

describe(trend, () => {
  it("compares a period with the one before", () => {
    expect(trend(15, 10)).toStrictEqual({ direction: "up", percent: 50 });
    expect(trend(5, 10)).toStrictEqual({ direction: "down", percent: 50 });
    expect(trend(10, 10)).toStrictEqual({ direction: "flat", percent: 0 });
  });

  it("has no percentage when there was nothing before", () => {
    expect(trend(4, 0)).toStrictEqual({ direction: "up", percent: null });
    expect(trend(0, 0)).toStrictEqual({ direction: "flat", percent: null });
  });
});

describe(bucketFor, () => {
  it("moves from days to weeks to months as the range grows", () => {
    expect(bucketFor(7)).toBe("day");
    expect(bucketFor(30)).toBe("day");
    expect(bucketFor(90)).toBe("week");
    expect(bucketFor(365)).toBe("month");
  });
});

describe(toBars, () => {
  it("keeps one bar a day, in dollars", () => {
    const bars = toBars(daysEndingOnWithRisingSignups(3), "day");

    expect(bars).toStrictEqual([
      { name: "Oct 9", signups: 1, revenue: 2.5 },
      { name: "Oct 10", signups: 2, revenue: 2.5 },
      { name: "Oct 11", signups: 3, revenue: 2.5 },
    ]);
  });

  it("sums weeks from the first day, leaving the last one short", () => {
    const bars = toBars(daysEndingOnWithRisingSignups(90), "week");

    expect(bars).toHaveLength(13);
    expect(bars[0]).toStrictEqual({
      name: "Jul 14",
      signups: 28,
      revenue: 17.5,
    });
    expect(bars[12]).toStrictEqual({
      name: "Oct 6",
      signups: 525,
      revenue: 15,
    });
  });

  it("groups a year by calendar month and tells its two Octobers apart", () => {
    const bars = toBars(daysEndingOnWithRisingSignups(365), "month");

    expect(bars).toHaveLength(13);
    expect(bars[0].name).toBe("Oct 25");
    expect(bars[12].name).toBe("Oct 26");
    expect(bars.reduce((sum, bar) => sum + bar.signups, 0)).toBe(
      (365 * 366) / 2
    );
  });

  it("has no bars without days", () => {
    expect(toBars([], "month")).toStrictEqual([]);
  });
});

describe(growthPoints, () => {
  it("counts back from today's total to each day's", () => {
    const points = growthPoints(daysEndingOnWithRisingSignups(3), 100);

    expect(points.map((point) => point.accounts)).toStrictEqual([95, 97, 100]);
    expect(points[2].date.toISOString()).toBe("2026-10-11T12:00:00.000Z");
  });
});

describe(usagePoints, () => {
  it("names the counters the way the chart reads them", () => {
    expect(usagePoints(daysEndingOnWithRisingSignups(1))).toStrictEqual([
      {
        date: new Date("2026-10-11T12:00:00Z"),
        sends: 3,
        links: 2,
        views: 5,
      },
    ]);
  });
});
