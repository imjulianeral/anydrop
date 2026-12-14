import { assert, describe, it } from "@effect/vitest";
import { Unowned } from "alchemy/AdoptPolicy";
import { findProvider } from "alchemy/Provider";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { interceptNetwork } from "../network.test-utils.ts";
import { createWebhook, getWebhook } from "./Api.ts";
import {
  deployedBy,
  lifecycle,
  serveCreemApi,
} from "./creem-api.test-utils.ts";
import { SubscriptionCanceled, SubscriptionPaid } from "./Events.ts";
import { Webhook } from "./Webhook.ts";
import type { WebhookProps } from "./Webhook.ts";

const server = interceptNetwork();

const billing = {
  events: [SubscriptionPaid, SubscriptionCanceled, "checkout.completed"],
  url: "https://api.phemera.link/webhooks/creem",
} satisfies WebhookProps;

const reconcileFresh = (news: WebhookProps) =>
  Effect.gen(function* () {
    const provider = yield* findProvider(Webhook);
    return yield* provider.reconcile({
      ...lifecycle("BillingWebhook"),
      news,
      olds: undefined,
      output: undefined,
    });
  });

describe("Creem.Webhook", () => {
  it.effect(
    "creates an endpoint named for its stack and keeps the secret Creem returns once",
    () =>
      Effect.gen(function* () {
        const creem = serveCreemApi(server);

        const created = yield* reconcileFresh(billing);

        assert.strictEqual(created.name, "alchemy/Phemera/test/BillingWebhook");
        assert.deepStrictEqual(created.events, [
          "checkout.completed",
          "subscription.canceled",
          "subscription.paid",
        ]);
        assert.strictEqual(created.status, "enabled");
        assert.strictEqual(
          Redacted.value(created.secret),
          creem.webhooks.get(created.id)?.secret
        );
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect(
    "url and event changes update the endpoint in place, secret intact",
    () =>
      Effect.gen(function* () {
        const creem = serveCreemApi(server);
        const provider = yield* findProvider(Webhook);
        const created = yield* reconcileFresh(billing);

        const moved = yield* provider.reconcile({
          ...lifecycle("BillingWebhook"),
          news: {
            events: ["subscription.paid"],
            url: "https://billing.phemera.link/webhooks/creem",
          },
          olds: billing,
          output: created,
        });

        assert.strictEqual(moved.id, created.id);
        assert.strictEqual(
          Redacted.value(moved.secret),
          Redacted.value(created.secret)
        );
        const live = yield* getWebhook(created.id);
        assert.strictEqual(
          live.url,
          "https://billing.phemera.link/webhooks/creem"
        );
        assert.deepStrictEqual(live.events, ["subscription.paid"]);
        assert.strictEqual(creem.webhooks.size, 1);
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("the same events in another order change nothing", () =>
    Effect.gen(function* () {
      const creem = serveCreemApi(server);
      const provider = yield* findProvider(Webhook);
      const created = yield* reconcileFresh(billing);
      const writesAfterCreate = creem.writes.length;

      yield* provider.reconcile({
        ...lifecycle("BillingWebhook"),
        news: { ...billing, events: [...billing.events].toReversed() },
        olds: billing,
        output: created,
      });

      assert.strictEqual(creem.writes.length, writesAfterCreate);
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("disabling pauses deliveries without deleting the endpoint", () =>
    Effect.gen(function* () {
      serveCreemApi(server);
      const provider = yield* findProvider(Webhook);
      const created = yield* reconcileFresh(billing);

      const paused = yield* provider.reconcile({
        ...lifecycle("BillingWebhook"),
        news: { ...billing, disabled: true },
        olds: billing,
        output: created,
      });

      assert.strictEqual(paused.id, created.id);
      assert.strictEqual((yield* getWebhook(created.id)).status, "disabled");
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect(
    "a lost state row finds the endpoint by name and asks Creem for its secret",
    () =>
      Effect.gen(function* () {
        const creem = serveCreemApi(server);
        const first = yield* reconcileFresh(billing);

        const recovered = yield* reconcileFresh(billing);

        assert.strictEqual(recovered.id, first.id);
        assert.strictEqual(
          Redacted.value(recovered.secret),
          Redacted.value(first.secret)
        );
        assert.strictEqual(creem.webhooks.size, 1);
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("read reports an endpoint another stack named as unowned", () =>
    Effect.gen(function* () {
      serveCreemApi(server);
      const theirs = yield* reconcileFresh(billing).pipe(
        Effect.provide(deployedBy("SomeoneElse"))
      );

      const { read } = yield* findProvider(Webhook);
      assert.isDefined(read);
      const seen = yield* read({
        fqn: "BillingWebhook",
        id: "BillingWebhook",
        instanceId: "BillingWebhook-instance",
        olds: billing,
        output: theirs,
      });

      assert.strictEqual(seen?.id, theirs.id);
      assert.isTrue(Unowned.is(seen));
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("deleting removes the endpoint, and deleting again succeeds", () =>
    Effect.gen(function* () {
      const creem = serveCreemApi(server);
      const provider = yield* findProvider(Webhook);
      const created = yield* reconcileFresh(billing);
      const remove = provider.delete({
        ...lifecycle("BillingWebhook"),
        olds: billing,
        output: created,
      });

      yield* remove;
      yield* remove;

      assert.strictEqual(creem.webhooks.size, 0);
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("list returns only endpoints Alchemy named", () =>
    Effect.gen(function* () {
      serveCreemApi(server, { pageSize: 1 });
      const provider = yield* findProvider(Webhook);
      const ours = yield* reconcileFresh(billing);
      yield* createWebhook({
        events: [],
        name: "Affiliate tracker",
        url: "https://affiliates.example/creem",
      });

      const listed = yield* provider.list();

      assert.deepStrictEqual(
        listed.map((webhook) => webhook.id),
        [ours.id]
      );
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );
});
