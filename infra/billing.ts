import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Redacted from "effect/Redacted";

import { apiUrlForKey } from "./creem/AuthProvider.ts";
import { consumeEvents } from "./creem/ConsumeEvents.ts";
import {
  CheckoutCompleted,
  SubscriptionActive,
  SubscriptionCanceled,
  SubscriptionExpired,
  SubscriptionPaid,
  SubscriptionPastDue,
  SubscriptionPaused,
  SubscriptionScheduledCancel,
  SubscriptionTrialing,
  SubscriptionUnpaid,
  SubscriptionUpdate,
  refId,
} from "./creem/Events.ts";
import type { EventOf } from "./creem/Events.ts";
import { Product } from "./creem/Product.ts";
import { websiteOrigin } from "./domain.ts";

export const BILLING_SYNC_PATH = "/internal/billing/creem";

export const isBillingSyncPath = (url: string) =>
  new URL(url, "http://billing.invalid").pathname === BILLING_SYNC_PATH;

export const BillingSecret = Config.Redacted("BILLING_SECRET");

export const CreemApiKey = Config.Redacted("CREEM_API_KEY");

export const CreemApiUrl = Effect.gen(function* () {
  const key = yield* CreemApiKey;
  const override = yield* Config.String("CREEM_API_URL").pipe(
    Config.withDefault("")
  );
  return apiUrlForKey(Redacted.value(key), override);
});

type Interval = "month" | "year";

interface Offer {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly prices: Record<Interval, number>;
}

const offers: readonly Offer[] = [
  {
    description: "100 GB of storage, files up to 10 GB, kept up to 7 days.",
    id: "pro",
    name: "Phemera Pro",
    prices: { month: 400, year: 4000 },
  },
  {
    description:
      "1 TB of shared storage, files up to 100 GB, 10 seats and a custom domain.",
    id: "team",
    name: "Phemera Team",
    prices: { month: 2500, year: 25_000 },
  },
  {
    description:
      "2.5 TB of shared storage, files up to 500 GB, 25 seats and 10 custom domains.",
    id: "multi_team",
    name: "Phemera Multi Team",
    prices: { month: 5000, year: 50_000 },
  },
  {
    description:
      "Custom domains on top of a Multi Team plan's ten, per domain.",
    id: "extra_domain",
    name: "Phemera extra domains",
    prices: { month: 100, year: 1000 },
  },
];

const intervals: readonly Interval[] = ["month", "year"];

const billingPeriods = { month: "every-month", year: "every-year" } as const;

const cadence = { month: "monthly", year: "yearly" } as const;

const pascal = (id: string) =>
  id
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");

export const CreemCatalog = Effect.gen(function* () {
  const keys: string[] = [];
  const productIds: Output.Output<string>[] = [];

  for (const offer of offers) {
    for (const interval of intervals) {
      const key = `${offer.id}_${interval}`;
      const product = yield* Product(
        `${pascal(offer.id)}${pascal(interval)}Product`,
        {
          billingPeriod: billingPeriods[interval],
          currency: "USD",
          defaultSuccessUrl: `${websiteOrigin}/?billing=success`,
          description: offer.description,
          metadata: { plan_key: key },
          name: `${offer.name} (${cadence[interval]})`,
          price: offer.prices[interval],
          taxCategory: "saas",
          taxMode: "exclusive",
        }
      );
      keys.push(key);
      productIds.push(product.id);
    }
  }

  return {
    products: Output.all(...productIds).pipe(
      Output.map((ids) =>
        JSON.stringify(
          Object.fromEntries(keys.map((key, index) => [key, ids[index]]))
        )
      )
    ),
  };
});

const billingEvents = [
  CheckoutCompleted,
  SubscriptionActive,
  SubscriptionPaid,
  SubscriptionUpdate,
  SubscriptionTrialing,
  SubscriptionPastDue,
  SubscriptionUnpaid,
  SubscriptionPaused,
  SubscriptionScheduledCancel,
  SubscriptionCanceled,
  SubscriptionExpired,
] as const;

type BillingEvent = EventOf<(typeof billingEvents)[number]>;

interface SyncBody {
  subscription: string;
  transaction?: string;
  user_id?: string;
}

export const syncBody = (event: BillingEvent): SyncBody | undefined => {
  if (event.type === "checkout.completed") {
    const subscription = refId(event.object.subscription);
    const userId = event.object.metadata?.user_id;
    if (!subscription) {
      return;
    }
    return typeof userId === "string"
      ? { subscription, user_id: userId }
      : { subscription };
  }
  const transaction =
    event.type === "subscription.paid"
      ? event.object.last_transaction_id
      : undefined;
  return transaction
    ? { subscription: event.object.id, transaction }
    : { subscription: event.object.id };
};

interface BackendStub {
  fetch: (
    request: HttpServerRequest.HttpServerRequest
  ) => Effect.Effect<{ readonly status: number }, unknown>;
}

export const forwardCreemEvents = (
  backend: () => BackendStub,
  secret: Redacted.Redacted<string>
) =>
  consumeEvents({ events: billingEvents }, (event) =>
    Effect.gen(function* () {
      const body = syncBody(event);
      if (!body) {
        return;
      }

      const response = yield* backend().fetch(
        HttpServerRequest.fromWeb(
          new Request(`http://backend${BILLING_SYNC_PATH}`, {
            body: JSON.stringify(body),
            headers: {
              authorization: `Bearer ${Redacted.value(secret)}`,
              "content-type": "application/json",
            },
            method: "POST",
          })
        )
      );
      if (response.status >= 300) {
        return yield* Effect.die(
          new Error(`billing sync answered ${response.status}`)
        );
      }
    }).pipe(Effect.orDie)
  );
