import { Unowned } from "alchemy/AdoptPolicy";
import * as Provider from "alchemy/Provider";
import { Resource } from "alchemy/Resource";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import type { ApiWebhook, WebhookBody } from "./Api.ts";
import {
  createWebhook,
  deleteWebhook,
  getWebhook,
  getWebhookSecret,
  isMissing,
  listWebhooks,
  updateWebhook,
} from "./Api.ts";
import { isManagedWebhookName, webhookName } from "./Ownership.ts";
import type { Providers } from "./Providers.ts";

export type WebhookEvent = string | { readonly type: string };

export interface WebhookProps {
  url: string;
  events: readonly WebhookEvent[];
  disabled?: boolean;
}

export interface WebhookAttributes {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: "enabled" | "disabled";
  secret: Redacted.Redacted<string>;
  mode: string;
}

export type WebhookResource = Resource<
  "Creem.Webhook",
  WebhookProps,
  WebhookAttributes,
  never,
  Providers
>;

export const Webhook = Resource<WebhookResource>("Creem.Webhook");

const eventTypes = (events: readonly WebhookEvent[]) =>
  [
    ...new Set(
      events.map((event) => (typeof event === "string" ? event : event.type))
    ),
  ].toSorted();

const sameEvents = (a: readonly string[], b: readonly string[]) => {
  const left = eventTypes(a);
  const right = eventTypes(b);
  return (
    left.length === right.length &&
    left.every((type, index) => type === right[index])
  );
};

const toAttributes = (
  webhook: ApiWebhook,
  secret: Redacted.Redacted<string>
): WebhookAttributes => ({
  events: eventTypes(webhook.events),
  id: webhook.id,
  mode: webhook.mode,
  name: webhook.name ?? "",
  secret,
  status: webhook.status,
  url: webhook.url,
});

const byId = (id: string) =>
  getWebhook(id).pipe(
    Effect.catchIf(isMissing, () => Effect.succeed(undefined))
  );

const observe = Effect.fn(function* (name: string, webhookId?: string) {
  const known = webhookId ? yield* byId(webhookId) : undefined;
  if (known) {
    return known;
  }
  const webhooks = yield* listWebhooks();
  return webhooks.find((webhook) => webhook.name === name);
});

const secretOf = (webhook: ApiWebhook, known?: Redacted.Redacted<string>) => {
  if (webhook.secret) {
    return Effect.succeed(Redacted.make(webhook.secret));
  }
  if (known) {
    return Effect.succeed(known);
  }
  return getWebhookSecret(webhook.id).pipe(Effect.map(Redacted.make));
};

export const WebhookProvider = () =>
  Provider.succeed(Webhook, {
    stables: ["id", "secret", "mode"],

    read: Effect.fn(function* ({ id, output }) {
      const name = yield* webhookName(id);
      const webhook = yield* observe(name, output?.id);
      if (!webhook) {
        return;
      }
      const attributes = toAttributes(
        webhook,
        yield* secretOf(webhook, output?.secret)
      );
      return webhook.name === name ? attributes : Unowned(attributes);
    }),

    list: Effect.fn(function* () {
      const webhooks = yield* listWebhooks();
      const managed = webhooks.filter((webhook) =>
        isManagedWebhookName(webhook.name)
      );
      return yield* Effect.all(
        managed.map((webhook) =>
          secretOf(webhook).pipe(
            Effect.map((secret) => toAttributes(webhook, secret))
          )
        )
      );
    }),

    reconcile: Effect.fn(function* ({ id, news, output }) {
      const name = yield* webhookName(id);
      const events = eventTypes(news.events);
      const status = news.disabled ? "disabled" : "enabled";

      const current =
        (yield* observe(name, output?.id)) ??
        (yield* createWebhook({ events, name, url: news.url }));
      const secret = yield* secretOf(current, output?.secret);

      const changes: WebhookBody = {
        ...(current.url === news.url ? {} : { url: news.url }),
        ...(current.name === name ? {} : { name }),
        ...(sameEvents(current.events, events) ? {} : { events }),
        ...(current.status === status ? {} : { status }),
      };
      if (Object.keys(changes).length === 0) {
        return toAttributes(current, secret);
      }
      return toAttributes(yield* updateWebhook(current.id, changes), secret);
    }),

    delete: Effect.fn(function* ({ output }) {
      yield* deleteWebhook(output.id).pipe(
        Effect.catchIf(isMissing, () => Effect.void)
      );
    }),
  });
