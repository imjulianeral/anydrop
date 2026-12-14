import { assert, describe, it } from "@effect/vitest";
import { Unowned } from "alchemy/AdoptPolicy";
import { findProvider } from "alchemy/Provider";
import * as Effect from "effect/Effect";

import { interceptNetwork } from "../network.test-utils.ts";
import { CreemApiError, createProduct, getProduct } from "./Api.ts";
import {
  CREEM_TEST_KEY,
  deployedBy,
  lifecycle,
  serveCreemApi,
} from "./creem-api.test-utils.ts";
import { Product } from "./Product.ts";
import type { ProductProps } from "./Product.ts";

const server = interceptNetwork();

const proMonthly = {
  billingPeriod: "every-month",
  currency: "USD",
  description: "100 GB of storage.",
  metadata: { plan: "pro_month" },
  name: "Phemera Pro",
  price: 400,
} satisfies ProductProps;

const reconcileFresh = (id: string, news: ProductProps, instanceId?: string) =>
  Effect.gen(function* () {
    const provider = yield* findProvider(Product);
    return yield* provider.reconcile({
      ...lifecycle(id, instanceId),
      news,
      olds: undefined,
      output: undefined,
    });
  });

describe("Creem.Product", () => {
  it.effect(
    "creates a recurring product stamped with the stack that owns it",
    () =>
      Effect.gen(function* () {
        serveCreemApi(server);

        const created = yield* reconcileFresh("ProMonthly", proMonthly);

        assert.match(created.id, /^prod_/u);
        assert.strictEqual(created.price, 400);
        assert.strictEqual(created.billingPeriod, "every-month");
        assert.strictEqual(created.status, "active");
        assert.deepStrictEqual(created.metadata, { plan: "pro_month" });

        const live = yield* getProduct(created.id);
        assert.strictEqual(live.billing_type, "recurring");
        assert.deepStrictEqual(live.metadata, {
          alchemy_id: "ProMonthly",
          alchemy_stack: "Phemera",
          alchemy_stage: "test",
          plan: "pro_month",
        });
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("a one-off product is sold outright", () =>
    Effect.gen(function* () {
      serveCreemApi(server);

      const created = yield* reconcileFresh("Lifetime", {
        ...proMonthly,
        billingPeriod: "once",
      });

      assert.strictEqual(
        (yield* getProduct(created.id)).billing_type,
        "onetime"
      );
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("reconciling unchanged props writes nothing", () =>
    Effect.gen(function* () {
      const creem = serveCreemApi(server);
      const provider = yield* findProvider(Product);
      const created = yield* reconcileFresh("ProMonthly", proMonthly);
      const writesAfterCreate = creem.writes.length;

      const again = yield* provider.reconcile({
        ...lifecycle("ProMonthly"),
        news: proMonthly,
        olds: proMonthly,
        output: created,
      });

      assert.strictEqual(again.id, created.id);
      assert.strictEqual(creem.writes.length, writesAfterCreate);
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("price and name changes update the same product in place", () =>
    Effect.gen(function* () {
      const creem = serveCreemApi(server);
      const provider = yield* findProvider(Product);
      const created = yield* reconcileFresh("ProMonthly", proMonthly);

      const updated = yield* provider.reconcile({
        ...lifecycle("ProMonthly"),
        news: { ...proMonthly, name: "Phemera Pro+", price: 500 },
        olds: proMonthly,
        output: created,
      });

      assert.strictEqual(updated.id, created.id);
      assert.strictEqual(updated.price, 500);
      assert.strictEqual(updated.name, "Phemera Pro+");
      assert.deepStrictEqual(creem.writes, [
        "POST /v1/products",
        `PATCH /v1/products/${created.id}`,
      ]);
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect(
    "a lost state row finds its product again instead of creating a second",
    () =>
      Effect.gen(function* () {
        const creem = serveCreemApi(server);
        const first = yield* reconcileFresh(
          "ProMonthly",
          proMonthly,
          "first-attempt"
        );

        const retried = yield* reconcileFresh(
          "ProMonthly",
          proMonthly,
          "second-attempt"
        );

        assert.strictEqual(retried.id, first.id);
        assert.strictEqual(creem.products.size, 1);
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect(
    "an interrupted create retried with the same instance makes one product",
    () =>
      Effect.gen(function* () {
        const creem = serveCreemApi(server);
        const body = {
          billing_period: "every-month",
          billing_type: "recurring",
          currency: "USD",
          description: "orphan",
          name: "Orphan",
          price: 100,
        } as const;

        const first = yield* createProduct(body, "alchemy-product-same");
        const second = yield* createProduct(body, "alchemy-product-same");

        assert.strictEqual(second.id, first.id);
        assert.strictEqual(creem.products.size, 1);
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("read reports another stack's product as unowned", () =>
    Effect.gen(function* () {
      serveCreemApi(server);
      const theirs = yield* reconcileFresh("ProMonthly", proMonthly).pipe(
        Effect.provide(deployedBy("SomeoneElse"))
      );

      const { read } = yield* findProvider(Product);
      assert.isDefined(read);
      const seen = yield* read({
        fqn: "ProMonthly",
        id: "ProMonthly",
        instanceId: "ProMonthly-instance",
        olds: proMonthly,
        output: theirs,
      });

      assert.strictEqual(seen?.id, theirs.id);
      assert.isTrue(Unowned.is(seen));
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("read finds our own product with no prior state, owned", () =>
    Effect.gen(function* () {
      serveCreemApi(server);
      const ours = yield* reconcileFresh("ProMonthly", proMonthly);

      const { read } = yield* findProvider(Product);
      assert.isDefined(read);
      const seen = yield* read({
        fqn: "ProMonthly",
        id: "ProMonthly",
        instanceId: "ProMonthly-instance",
        olds: proMonthly,
        output: undefined,
      });

      assert.strictEqual(seen?.id, ours.id);
      assert.isFalse(Unowned.is(seen));
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect(
    "deleting archives the product, twice is fine, and a redeploy revives it",
    () =>
      Effect.gen(function* () {
        serveCreemApi(server);
        const provider = yield* findProvider(Product);
        const created = yield* reconcileFresh("ProMonthly", proMonthly);
        const remove = provider.delete({
          ...lifecycle("ProMonthly"),
          olds: proMonthly,
          output: created,
        });

        yield* remove;
        yield* remove;
        assert.strictEqual((yield* getProduct(created.id)).status, "archived");

        const revived = yield* provider.reconcile({
          ...lifecycle("ProMonthly"),
          news: proMonthly,
          olds: proMonthly,
          output: created,
        });
        assert.strictEqual(revived.id, created.id);
        assert.strictEqual(revived.status, "active");
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("deleting a product Creem no longer has succeeds", () =>
    Effect.gen(function* () {
      serveCreemApi(server);
      const provider = yield* findProvider(Product);
      const created = yield* reconcileFresh("ProMonthly", proMonthly);

      yield* provider.delete({
        ...lifecycle("ProMonthly"),
        olds: proMonthly,
        output: { ...created, id: "prod_gone" },
      });
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("a new tax category plans a replacement; other changes don't", () =>
    Effect.gen(function* () {
      const { diff } = yield* findProvider(Product);
      assert.isDefined(diff);
      const plan = (olds: ProductProps, news: ProductProps) =>
        diff({
          fqn: "ProMonthly",
          id: "ProMonthly",
          instanceId: "ProMonthly-instance",
          newBindings: [],
          news,
          oldBindings: [],
          olds,
          output: undefined,
        });
      const saas = {
        ...proMonthly,
        taxCategory: "saas",
      } satisfies ProductProps;

      assert.deepStrictEqual(
        yield* plan(saas, { ...saas, taxCategory: "digital-goods-service" }),
        { action: "replace" }
      );
      assert.isUndefined(yield* plan(saas, { ...saas, price: 900 }));
    }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect(
    "list pages through Creem and keeps only active, stack-managed products",
    () =>
      Effect.gen(function* () {
        serveCreemApi(server, { pageSize: 2 });
        const provider = yield* findProvider(Product);
        for (const id of ["Pro", "Team", "MultiTeam"]) {
          yield* reconcileFresh(id, { ...proMonthly, name: id });
        }
        const archived = yield* reconcileFresh("Old", proMonthly);
        yield* provider.delete({
          ...lifecycle("Old"),
          olds: proMonthly,
          output: archived,
        });
        yield* createProduct(
          {
            billing_type: "onetime",
            currency: "USD",
            description: "made in the dashboard",
            name: "Handmade",
            price: 100,
          },
          "dashboard"
        );

        const listed = yield* provider.list();

        assert.deepStrictEqual(
          listed.map((product) => product.name).toSorted(),
          ["MultiTeam", "Pro", "Team"]
        );
      }).pipe(Effect.provide(deployedBy("Phemera")))
  );

  it.effect("a key Creem rejects fails with the API's status", () =>
    Effect.gen(function* () {
      serveCreemApi(server);

      const error = yield* reconcileFresh("ProMonthly", proMonthly).pipe(
        Effect.flip
      );

      assert.instanceOf(error, CreemApiError);
      assert.strictEqual(error.status, 401);
    }).pipe(Effect.provide(deployedBy("Phemera", `${CREEM_TEST_KEY}_revoked`)))
  );
});
