import { describe, expect, it } from "vitest";

import { pageSummary, planNote, signInSummary } from "#/lib/accounts.ts";
import type { Account } from "#/lib/backoffice.ts";

const account = (fields: Partial<Account>) =>
  ({
    id: "a",
    name: "Ada",
    email: null,
    plan: "free",
    operator: false,
    created_at: "2026-10-01T00:00:00Z",
    sign_in: [],
    team: null,
    subscription: null,
    devices: 0,
    last_seen_at: null,
    paid_cents: 0,
    ...fields,
  }) satisfies Account;

const subscription = (
  fields: Partial<NonNullable<Account["subscription"]>>
) => ({
  plan: "pro" as const,
  interval: "month" as const,
  status: "active",
  extra_domains: 0,
  current_period_end: "2026-11-03T12:00:00Z",
  cancel_at_period_end: false,
  ...fields,
});

const note = (fields: Parameters<typeof subscription>[0]) =>
  planNote(account({ subscription: subscription(fields) }));

const page = (total: number, number: number, rows: number) => ({
  total,
  page: number,
  page_size: 25,
  users: Array.from({ length: rows }),
});

describe(signInSummary, () => {
  it("lists methods in one order, whatever the server's", () => {
    expect(signInSummary(["email", "passkey"])).toBe("Passkey, Password");
    expect(signInSummary([])).toBe("");
  });
});

describe(planNote, () => {
  it("says when a live subscription renews or ends", () => {
    expect(planNote(account({ subscription: subscription({}) }))).toBe(
      "Monthly, renews Nov 3, 2026"
    );
    expect(
      planNote(
        account({
          subscription: subscription({
            interval: "year",
            cancel_at_period_end: true,
          }),
        })
      )
    ).toBe("Yearly, ends Nov 3, 2026");
  });

  it("keeps a subscription Creem will cancel at period end live until then", () => {
    expect(
      planNote(
        account({
          subscription: subscription({
            cancel_at_period_end: true,
            status: "scheduled_cancel",
          }),
        })
      )
    ).toBe("Monthly, ends Nov 3, 2026");
  });

  it("covers plans granted without Creem, late payments and ended ones", () => {
    expect(note({ current_period_end: null })).toBe("Monthly");
    expect(note({ status: "past_due" })).toBe("Monthly, payment past due");
    expect(note({ status: "canceled" })).toBe("Subscription ended");
  });

  it("names the team, and has nothing to say about a plain free account", () => {
    expect(planNote(account({ team: { name: "Crew", role: "member" } }))).toBe(
      "Member of Crew"
    );
    expect(
      planNote(
        account({
          subscription: subscription({ current_period_end: null }),
          team: { name: "Crew", role: "owner" },
        })
      )
    ).toBe("Monthly · Owns Crew");
    expect(planNote(account({}))).toBeNull();
  });
});

describe(pageSummary, () => {
  it("gives the rows on screen out of the total", () => {
    expect(pageSummary(page(132, 1, 25))).toBe("1–25 of 132");
    expect(pageSummary(page(132, 6, 7))).toBe("126–132 of 132");
    expect(pageSummary(page(1234, 2, 25))).toBe("26–50 of 1,234");
  });

  it("handles no matches and a page past the end", () => {
    expect(pageSummary(page(0, 1, 0))).toBe("No accounts");
    expect(pageSummary(page(30, 3, 0))).toBe("0 of 30");
  });
});
