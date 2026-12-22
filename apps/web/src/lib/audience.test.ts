import { describe, expect, it } from "vitest";

import type { ShortLink } from "#/lib/api.ts";
import {
  audienceTotals,
  channelShares,
  countryFlag,
  countryName,
  hourGrid,
  peakHour,
  shares,
  sourceChannel,
  topLinks,
} from "#/lib/audience.ts";
import type { AudienceCount } from "#/lib/audience.ts";

describe("audience totals", () => {
  it("sums the kind and days in range", () => {
    const daily = [
      { day: "2026-09-01", kind: "url", opens: 5, bots: 2, visitors: 3 },
      { day: "2026-09-02", kind: "url", opens: 1, bots: 0, visitors: 1 },
      { day: "2026-09-02", kind: "file", opens: 4, bots: 1, visitors: 4 },
      { day: "2026-09-03", kind: "url", opens: 9, bots: 9, visitors: 9 },
    ] as const;
    const range = { start: "2026-09-01", end: "2026-09-02" };

    expect(audienceTotals([...daily], "all", range)).toStrictEqual({
      opens: 10,
      bots: 3,
      visitors: 8,
    });
    expect(audienceTotals([...daily], "url", range).opens).toBe(6);
  });
});

describe(shares, () => {
  const breakdown: AudienceCount[] = [
    { kind: "url", dimension: "country", value: "DE", count: 3 },
    { kind: "text", dimension: "country", value: "DE", count: 1 },
    { kind: "url", dimension: "country", value: "US", count: 4 },
    { kind: "url", dimension: "device", value: "mobile", count: 8 },
  ];

  it("merges kinds, sorts biggest first and rounds percentages", () => {
    expect(shares(breakdown, "all", "country")).toStrictEqual([
      { value: "DE", count: 4, percent: 50 },
      { value: "US", count: 4, percent: 50 },
    ]);
    expect(shares(breakdown, "url", "country")[0]).toStrictEqual({
      value: "US",
      count: 4,
      percent: 57,
    });
  });
});

describe("source channels", () => {
  it.each([
    ["direct", "direct"],
    ["instagram.com", "social"],
    ["x.com", "social"],
    ["ig", "social"],
    ["google.com", "search"],
    ["mail.google.com", "email"],
    ["newsletter", "email"],
    ["t.me", "messaging"],
    ["slack.com", "messaging"],
    ["example.org", "referral"],
  ])("%s is %s", (source, channel) => {
    expect(sourceChannel(source)).toBe(channel);
  });

  it("groups sources into channels", () => {
    expect(
      channelShares([
        { value: "instagram.com", count: 3, percent: 0 },
        { value: "facebook.com", count: 1, percent: 0 },
        { value: "direct", count: 4, percent: 0 },
      ])
    ).toStrictEqual([
      { value: "direct", count: 4, percent: 50 },
      { value: "social", count: 4, percent: 50 },
    ]);
  });
});

describe("hour grid", () => {
  it("shifts UTC hours into the viewer's zone, wrapping across the week", () => {
    const hours = [
      { value: "1-01", count: 2, percent: 0 },
      { value: "3-14", count: 5, percent: 0 },
    ];
    const newYorkWinterOffsetMinutes = 300;
    const { grid, max } = hourGrid(hours, newYorkWinterOffsetMinutes);

    expect(grid[6][20]).toBe(2);
    expect(grid[2][9]).toBe(5);
    expect(max).toBe(5);
    expect(peakHour(grid)).toStrictEqual({ day: 2, hour: 9, count: 5 });
  });

  it("ignores malformed values and has no peak without opens", () => {
    const { grid, max } = hourGrid([{ value: "9-99", count: 3, percent: 0 }]);

    expect(max).toBe(0);
    expect(peakHour(grid)).toBeNull();
  });
});

describe("countries", () => {
  it("names and flags ISO codes, with fallbacks", () => {
    expect(countryFlag("DE")).toBe("🇩🇪");
    expect(countryFlag("XX")).toBe("");
    expect(countryName("XX")).toBe("Unknown");
    expect(countryName("T1")).toBe("Tor network");
    expect(countryName("DE")).not.toBe("Unknown");
  });
});

describe("top links", () => {
  it("keeps opened links of the kind, labelled from live links when present", () => {
    const live = [{ code: "AAAAAAA", kind: "url" } as ShortLink];
    const rows = [
      {
        code: "AAAAAAA",
        kind: "url",
        opens: 9,
        visitors: 7,
        previous_opens: 3,
      },
      {
        code: "BBBBBBB",
        kind: "url",
        opens: 4,
        visitors: 4,
        previous_opens: 0,
      },
      {
        code: "CCCCCCC",
        kind: "file",
        opens: 2,
        visitors: 2,
        previous_opens: 0,
      },
      {
        code: "DDDDDDD",
        kind: "url",
        opens: 0,
        visitors: 0,
        previous_opens: 5,
      },
    ] as const;

    const top = topLinks([...rows], live, "url");

    expect(top.map((row) => row.code)).toStrictEqual(["AAAAAAA", "BBBBBBB"]);
    expect(top[0].link).toBe(live[0]);
    expect(top[1].link).toBeUndefined();
  });
});
