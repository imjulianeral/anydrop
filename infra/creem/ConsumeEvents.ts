import { AlchemyContext } from "alchemy/AlchemyContext";
import * as Namespace from "alchemy/Namespace";
import * as Output from "alchemy/Output";
import type { AlchemyPhase } from "alchemy/Phase";
import {
  isRedactedMarker,
  RuntimeContext,
  sanitizeKey,
} from "alchemy/RuntimeContext";
import { WebhookHost } from "alchemy/WebhookHost";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { EnvelopeSchema } from "./Events.ts";
import type { CreemEvent, EventOf, EventType } from "./Events.ts";
import { verify } from "./Signature.ts";
import { Webhook } from "./Webhook.ts";

export interface ConsumeEventsProps<
  E extends readonly EventType[] = readonly EventType[],
> {
  events: E;
  path?: string;
}

type Process = (event: CreemEvent) => Effect.Effect<void>;

export const webhookPath = (path?: string) => path ?? "/webhooks/creem";

export const webhookSecretEnvName = (path?: string) =>
  `CREEM_WEBHOOK_SECRET_${sanitizeKey(webhookPath(path))}`;

export const webhookLogicalId = (path?: string) =>
  `CreemWebhook${sanitizeKey(webhookPath(path))}`;

export type EventSourceService = <E extends readonly EventType[]>(
  id: string,
  props: ConsumeEventsProps<E>,
  process: (event: EventOf<E[number]>) => Effect.Effect<void>
) => Effect.Effect<void>;

export class EventSource extends Context.Service<
  EventSource,
  EventSourceService
>()("Creem/EventSource") {}

export const consumeEvents = Effect.fn(function* <
  const E extends readonly EventType[],
>(
  props: ConsumeEventsProps<E>,
  process: (event: EventOf<E[number]>) => Effect.Effect<void>
) {
  const source = yield* EventSource;
  yield* source(webhookLogicalId(props.path), props, process);
});

const asSecret = (raw: unknown) => {
  if (Redacted.isRedacted(raw)) {
    const value = Redacted.value(raw);
    return Predicate.isString(value) && value.length > 0 ? value : undefined;
  }
  if (isRedactedMarker(raw) && Predicate.isString(raw.value)) {
    return raw.value.length > 0 ? raw.value : undefined;
  }
  return Predicate.isString(raw) && raw.length > 0 ? raw : undefined;
};

const decodeEnvelope = Schema.decodeUnknownOption(
  Schema.fromJsonString(EnvelopeSchema)
);

export const handleDelivery = Effect.fn(function* (
  request: Request,
  secret: unknown,
  byType: ReadonlyMap<string, EventType>,
  process: Process
) {
  if (request.method !== "POST") {
    return new Response("method not allowed", { status: 405 });
  }
  const key = asSecret(secret);
  if (!key) {
    return new Response("webhook secret missing", { status: 500 });
  }

  const payload = yield* Effect.promise(() => request.text());
  const signature = request.headers.get("creem-signature") ?? "";
  if (!(yield* Effect.promise(() => verify(payload, signature, key)))) {
    return new Response("invalid signature", { status: 401 });
  }

  const envelope = decodeEnvelope(payload);
  if (Option.isNone(envelope)) {
    return new Response("invalid payload", { status: 400 });
  }
  const { eventType, id, object } = envelope.value;
  const event = byType.get(eventType);
  if (!event) {
    return new Response(null, { status: 200 });
  }
  const decoded = Schema.decodeUnknownOption(event.schema)(object);
  if (Option.isNone(decoded)) {
    return new Response("invalid event object", { status: 400 });
  }

  yield* process({ id, object: decoded.value, type: event.type });
  return new Response(null, { status: 200 });
});

const provisionWebhook = Effect.fn(function* (
  id: string,
  host: WebhookHost["Service"],
  path: string,
  events: readonly EventType[]
) {
  const context = yield* Effect.serviceOption(AlchemyContext);
  if (Option.isSome(context) && context.value.dev) {
    yield* Effect.logWarning(
      `Creem consumeEvents: no webhook for ${path} under alchemy dev; Creem only delivers to public URLs.`
    );
    return;
  }
  const webhook = yield* Webhook(id, {
    events: [...events],
    url: Output.interpolate`${host.url}${path}`,
  });
  yield* host.bind(`creem-webhook:${path}`, {
    env: { [webhookSecretEnvName(path)]: webhook.secret },
  });
});

export const ConsumeEventsLive = Layer.effect(
  EventSource,
  Effect.gen(function* () {
    const host = yield* WebhookHost;

    const source = Effect.fn(function* (
      id: string,
      props: ConsumeEventsProps,
      process: Process
    ) {
      const runtime = yield* RuntimeContext;
      const path = webhookPath(props.path);
      const byType = new Map(
        props.events.map((event) => [event.type, event] as const)
      );

      const phase: AlchemyPhase = globalThis.__ALCHEMY_RUNTIME__
        ? "runtime"
        : "plan";
      if (phase === "plan") {
        yield* Namespace.push(
          host.LogicalId,
          provisionWebhook(id, host, path, props.events)
        );
      }

      const secret = runtime.get<unknown>(webhookSecretEnvName(path));
      yield* host.route(path, (request) =>
        secret.pipe(
          Effect.flatMap((value) =>
            handleDelivery(request, value, byType, process)
          )
        )
      );
    });

    return source as EventSourceService;
  })
);
