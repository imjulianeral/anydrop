import { assert, describe, it } from "@effect/vitest";

import { isBillingSyncPath, syncBody } from "./billing.ts";

const subscription = {
  customer: { id: "cust_1" },
  id: "sub_1",
  product: "prod_pro_month",
  status: "active",
};

describe("Creem events handed to the backend", () => {
  it("a completed checkout passes its subscription and who bought it", () => {
    assert.deepStrictEqual(
      syncBody({
        id: "evt_1",
        object: {
          id: "ch_1",
          metadata: { user_id: "user-1" },
          subscription: { id: "sub_1" },
        },
        type: "checkout.completed",
      }),
      { subscription: "sub_1", user_id: "user-1" }
    );
  });

  it("a checkout without a subscription has nothing to sync", () => {
    assert.isUndefined(
      syncBody({
        id: "evt_1",
        object: { id: "ch_1" },
        type: "checkout.completed",
      })
    );
  });

  it("a payment passes the transaction along for revenue", () => {
    assert.deepStrictEqual(
      syncBody({
        id: "evt_2",
        object: { ...subscription, last_transaction_id: "tran_1" },
        type: "subscription.paid",
      }),
      { subscription: "sub_1", transaction: "tran_1" }
    );
  });

  it("other lifecycle events pass only the subscription", () => {
    assert.deepStrictEqual(
      syncBody({
        id: "evt_3",
        object: {
          ...subscription,
          last_transaction_id: "tran_1",
          status: "canceled",
        },
        type: "subscription.canceled",
      }),
      { subscription: "sub_1" }
    );
  });

  it("only the exact sync path is the Worker's own", () => {
    assert.isTrue(
      isBillingSyncPath("https://api.phemera.link/internal/billing/creem")
    );
    assert.isTrue(isBillingSyncPath("/internal/billing/creem?x=1"));
    assert.isFalse(isBillingSyncPath("/internal/billing/creem/extra"));
    assert.isFalse(isBillingSyncPath("/internal/billing/stripe"));
  });
});
