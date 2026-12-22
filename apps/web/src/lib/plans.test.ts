import { beforeEach, describe, expect, it } from "vitest";

import {
  LEDGER_PLANS,
  LEDGER_ROWS,
  monthsFree,
  planChoiceHref,
  takePlanChoice,
  takePlanChoiceFromUrl,
} from "./plans.ts";
import type { LedgerValue } from "./plans.ts";

const shown = (value: LedgerValue) =>
  value.kind === "text" ? value.text : value.kind;

const row = (id: string) =>
  LEDGER_PLANS.map((plan) =>
    shown(
      LEDGER_ROWS.find((entry) => entry.id === id)?.value(plan) ?? {
        kind: "none",
      }
    )
  );

const visit = (path: string) => {
  history.replaceState(null, "", path);
};

describe("the pricing ledger", () => {
  beforeEach(() => {
    sessionStorage.clear();
    visit("/");
  });

  it("lists Free first, then the paid plans as the backend sells them", () => {
    expect(LEDGER_PLANS.map((plan) => plan.id)).toStrictEqual([
      "free",
      "pro",
      "team",
      "multi_team",
    ]);
    expect(LEDGER_PLANS.map((plan) => plan.prices?.month ?? 0)).toStrictEqual([
      0, 500, 3000, 6500,
    ]);
  });

  it("reads each limit across the plans", () => {
    expect(row("file")).toStrictEqual(["2 GB", "10 GB", "100 GB", "500 GB"]);
    expect(row("storage")).toStrictEqual([
      "10 GB a day",
      "100 GB",
      "1 TB",
      "2.5 TB",
    ]);
    expect(row("kept")).toStrictEqual([
      "24 hours",
      "7 days",
      "7 days",
      "7 days",
    ]);
    expect(row("domains")).toStrictEqual(["none", "none", "1", "10"]);
  });

  it("marks which plans include each feature", () => {
    expect(row("devices")).toStrictEqual([
      "none",
      "included",
      "included",
      "included",
    ]);
    expect(row("link")).toStrictEqual([
      "none",
      "included",
      "included",
      "included",
    ]);
    expect(row("customization")).toStrictEqual([
      "none",
      "none",
      "included",
      "included",
    ]);
    expect(row("mcp")).toStrictEqual(["none", "none", "included", "included"]);
  });

  it("works out what yearly billing saves from the prices themselves", () => {
    expect(monthsFree({ month: 400, year: 4000 })).toBe(2);
    expect(monthsFree({ month: 400, year: 4800 })).toBe(0);
  });

  it("carries a plan picked on the pricing page through to Plan & billing once", () => {
    visit(
      `${planChoiceHref({ interval: "year", plan: "team" })}&billing=success`
    );

    expect(takePlanChoiceFromUrl()).toStrictEqual({
      interval: "year",
      plan: "team",
    });
    expect(location.href).toBe(`${location.origin}/?billing=success`);
    expect(takePlanChoice()).toStrictEqual({ interval: "year", plan: "team" });
    expect(takePlanChoice()).toBeNull();
  });

  it("ignores plans that aren't for sale", () => {
    visit("/?plan=enterprise&cadence=year");

    expect(takePlanChoiceFromUrl()).toBeNull();
    expect(takePlanChoice()).toBeNull();
  });
});
