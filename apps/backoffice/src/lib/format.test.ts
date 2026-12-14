import { describe, expect, it } from "vitest";

import {
  formatAgo,
  formatBytes,
  formatCompact,
  formatMoney,
  share,
} from "#/lib/format.ts";

describe(formatMoney, () => {
  it("drops the cents from whole dollar amounts only", () => {
    expect(formatMoney(2500)).toBe("$25");
    expect(formatMoney(2083)).toBe("$20.83");
    expect(formatMoney(1_234_500)).toBe("$12,345");
    expect(formatMoney(0)).toBe("$0");
  });
});

describe(formatBytes, () => {
  it("uses decimal units, like the plan limits", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(999)).toBe("999 B");
    expect(formatBytes(1500)).toBe("1.5 KB");
    expect(formatBytes(100_000_000_000)).toBe("100 GB");
    expect(formatBytes(2_500_000_000_000)).toBe("2.5 TB");
  });
});

describe(formatCompact, () => {
  it("shortens large counts", () => {
    expect(formatCompact(950)).toBe("950");
    expect(formatCompact(12_400)).toBe("12.4K");
  });
});

describe(share, () => {
  it("is a whole percent, and zero of nothing", () => {
    expect(share(1, 3)).toBe(33);
    expect(share(5, 0)).toBe(0);
  });
});

describe(formatAgo, () => {
  const now = Date.parse("2026-10-11T12:00:00Z");

  it("picks the largest unit that fits", () => {
    expect(formatAgo("2026-10-11T11:59:40Z", now)).toBe("just now");
    expect(formatAgo("2026-10-11T11:15:00Z", now)).toBe("45 minutes ago");
    expect(formatAgo("2026-10-10T12:00:00Z", now)).toBe("yesterday");
    expect(formatAgo("2026-10-01T12:00:00Z", now)).toBe("10 days ago");
    expect(formatAgo("2026-07-11T12:00:00Z", now)).toBe("3 months ago");
  });
});
