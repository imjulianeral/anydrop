import { createHmac } from "node:crypto";

import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { apiUrlForKey } from "./AuthProvider.ts";
import {
  handleDelivery,
  webhookPath,
  webhookSecretEnvName,
} from "./ConsumeEvents.ts";
import { CheckoutCompleted, SubscriptionPaid } from "./Events.ts";
import type { CreemEvent, EventType } from "./Events.ts";
import { verify } from "./Signature.ts";

const SECRET = "whsec_phemera";

const paidSubscription = {
  customer: { email: "ada@example.com", id: "cust_1" },
  id: "sub_1",
  items: [{ id: "sitem_1", product_id: "prod_pro", units: 1 }],
  last_transaction_id: "tran_1",
  metadata: { user_id: "user-1" },
  object: "subscription",
  product: { id: "prod_pro", name: "Phemera Pro" },
  status: "active",
};

const envelope = (eventType: string, object: unknown) =>
  JSON.stringify({
    created_at: 1_790_000_000_000,
    eventType,
    id: "evt_1",
    object,
  });

const creemSignature = (payload: string, secret = SECRET) =>
  createHmac("sha256", secret).update(payload).digest("hex");

const delivery = (
  payload: string,
  signature = creemSignature(payload),
  method = "POST"
) =>
  new Request("https://api.phemera.link/webhooks/creem", {
    body: method === "POST" ? payload : null,
    headers: {
      "content-type": "application/json",
      "creem-signature": signature,
    },
    method,
  });

const subscribedTo = (...events: EventType[]) =>
  new Map(events.map((event) => [event.type, event] as const));

const recorder = () => {
  const received: CreemEvent[] = [];
  const process = (event: CreemEvent) =>
    Effect.sync(() => {
      received.push(event);
    });
  return { process, received };
};

describe("consumeEvents deliveries", () => {
  it.effect("a correctly signed event reaches its handler, decoded", () =>
    Effect.gen(function* () {
      const { process, received } = recorder();
      const payload = envelope("subscription.paid", paidSubscription);

      const response = yield* handleDelivery(
        delivery(payload),
        SECRET,
        subscribedTo(SubscriptionPaid, CheckoutCompleted),
        process
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(received.length, 1);
      const [event] = received;
      assert.strictEqual(event?.type, "subscription.paid");
      assert.strictEqual(event?.id, "evt_1");
      assert.deepInclude(event?.object, {
        id: "sub_1",
        last_transaction_id: "tran_1",
        status: "active",
      });
    })
  );

  it.effect(
    "the secret may arrive redacted, as the Worker binding holds it",
    () =>
      Effect.gen(function* () {
        const { process, received } = recorder();
        const payload = envelope("subscription.paid", paidSubscription);

        const response = yield* handleDelivery(
          delivery(payload),
          Redacted.make(SECRET),
          subscribedTo(SubscriptionPaid),
          process
        );

        assert.strictEqual(response.status, 200);
        assert.strictEqual(received.length, 1);
      })
  );

  it.effect(
    "a signature from another secret is refused before the handler runs",
    () =>
      Effect.gen(function* () {
        const { process, received } = recorder();
        const payload = envelope("subscription.paid", paidSubscription);

        const response = yield* handleDelivery(
          delivery(payload, creemSignature(payload, "whsec_attacker")),
          SECRET,
          subscribedTo(SubscriptionPaid),
          process
        );

        assert.strictEqual(response.status, 401);
        assert.strictEqual(received.length, 0);
      })
  );

  it.effect("a body changed after signing is refused", () =>
    Effect.gen(function* () {
      const { process, received } = recorder();
      const signed = envelope("subscription.paid", paidSubscription);
      const tampered = envelope("subscription.paid", {
        ...paidSubscription,
        status: "canceled",
      });

      const response = yield* handleDelivery(
        delivery(tampered, creemSignature(signed)),
        SECRET,
        subscribedTo(SubscriptionPaid),
        process
      );

      assert.strictEqual(response.status, 401);
      assert.strictEqual(received.length, 0);
    })
  );

  it.effect(
    "without a bound secret the delivery fails so Creem retries it",
    () =>
      Effect.gen(function* () {
        const { process } = recorder();
        const payload = envelope("subscription.paid", paidSubscription);

        const missing = yield* handleDelivery(
          delivery(payload),
          undefined,
          subscribedTo(SubscriptionPaid),
          process
        );
        const empty = yield* handleDelivery(
          delivery(payload),
          "",
          subscribedTo(SubscriptionPaid),
          process
        );

        assert.strictEqual(missing.status, 500);
        assert.strictEqual(empty.status, 500);
      })
  );

  it.effect("events nobody subscribed to are acknowledged and skipped", () =>
    Effect.gen(function* () {
      const { process, received } = recorder();
      const payload = envelope("dispute.created", { id: "dis_1" });

      const response = yield* handleDelivery(
        delivery(payload),
        SECRET,
        subscribedTo(SubscriptionPaid),
        process
      );

      assert.strictEqual(response.status, 200);
      assert.strictEqual(received.length, 0);
    })
  );

  it.effect("a signed event whose object doesn't decode is rejected", () =>
    Effect.gen(function* () {
      const { process, received } = recorder();
      const payload = envelope("subscription.paid", { id: 42 });

      const response = yield* handleDelivery(
        delivery(payload),
        SECRET,
        subscribedTo(SubscriptionPaid),
        process
      );

      assert.strictEqual(response.status, 400);
      assert.strictEqual(received.length, 0);
    })
  );

  it.effect("only POST is accepted", () =>
    Effect.gen(function* () {
      const { process } = recorder();

      const response = yield* handleDelivery(
        delivery("", "", "GET"),
        SECRET,
        subscribedTo(SubscriptionPaid),
        process
      );

      assert.strictEqual(response.status, 405);
    })
  );
});

describe("creem-signature", () => {
  it("matches Creem's documented HMAC-SHA256 hex, in either case", async () => {
    const payload = envelope("checkout.completed", { id: "ch_1" });
    const signature = creemSignature(payload);

    assert.isTrue(await verify(payload, signature, SECRET));
    assert.isTrue(await verify(payload, signature.toUpperCase(), SECRET));
    assert.isFalse(await verify(payload, signature.slice(1), SECRET));
    assert.isFalse(await verify(`${payload} `, signature, SECRET));
  });
});

describe("Creem configuration", () => {
  it("test keys use Creem's test API unless an URL is given", () => {
    assert.strictEqual(
      apiUrlForKey("creem_test_abc"),
      "https://test-api.creem.io"
    );
    assert.strictEqual(apiUrlForKey("creem_abc"), "https://api.creem.io");
    assert.strictEqual(
      apiUrlForKey("creem_test_abc", "https://api.creem.io"),
      "https://api.creem.io"
    );
  });

  it("each webhook path gets its own secret variable", () => {
    assert.strictEqual(webhookPath(), "/webhooks/creem");
    assert.strictEqual(
      webhookSecretEnvName(),
      "CREEM_WEBHOOK_SECRET__webhooks_creem"
    );
    assert.strictEqual(
      webhookSecretEnvName("/hooks/billing"),
      "CREEM_WEBHOOK_SECRET__hooks_billing"
    );
  });
});
