import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

const MetadataSchema = Schema.NullishOr(
  Schema.Record(Schema.String, Schema.Unknown)
);

const RefSchema = Schema.Union([
  Schema.String,
  Schema.Struct({ id: Schema.String }),
]);

export const refId = (ref: typeof RefSchema.Type | null | undefined) =>
  Predicate.isString(ref) ? ref : ref?.id;

export const SubscriptionSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.String,
  product: RefSchema,
  customer: RefSchema,
  metadata: Schema.optional(MetadataSchema),
  last_transaction_id: Schema.optional(Schema.NullishOr(Schema.String)),
  current_period_end_date: Schema.optional(Schema.NullishOr(Schema.String)),
});
export type CreemSubscription = typeof SubscriptionSchema.Type;

export const CheckoutSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.optional(Schema.String),
  request_id: Schema.optional(Schema.NullishOr(Schema.String)),
  product: Schema.optional(RefSchema),
  customer: Schema.optional(Schema.NullishOr(RefSchema)),
  subscription: Schema.optional(Schema.NullishOr(RefSchema)),
  metadata: Schema.optional(MetadataSchema),
});
export type CreemCheckout = typeof CheckoutSchema.Type;

export const RefundSchema = Schema.Struct({
  id: Schema.String,
  status: Schema.optional(Schema.String),
  refund_amount: Schema.optional(Schema.Number),
  refund_currency: Schema.optional(Schema.String),
  transaction: Schema.optional(Schema.NullishOr(RefSchema)),
  subscription: Schema.optional(Schema.NullishOr(RefSchema)),
  customer: Schema.optional(Schema.NullishOr(RefSchema)),
});
export type CreemRefund = typeof RefundSchema.Type;

export const EnvelopeSchema = Schema.Struct({
  id: Schema.String,
  eventType: Schema.String,
  created_at: Schema.Number,
  object: Schema.Unknown,
});

export interface EventType<Type extends string = string, Value = unknown> {
  readonly type: Type;
  readonly schema: Schema.Codec<Value, unknown>;
}

export interface CreemEvent<Type extends string = string, Value = unknown> {
  readonly type: Type;
  readonly id: string;
  readonly object: Value;
}

export type EventOf<E extends EventType> =
  E extends EventType<infer Type, infer Value>
    ? CreemEvent<Type, Value>
    : never;

const eventType = <const Type extends string, Value>(
  type: Type,
  schema: Schema.Codec<Value, unknown>
): EventType<Type, Value> => ({ schema, type });

export const CheckoutCompleted = eventType(
  "checkout.completed",
  CheckoutSchema
);
export const SubscriptionActive = eventType(
  "subscription.active",
  SubscriptionSchema
);
export const SubscriptionPaid = eventType(
  "subscription.paid",
  SubscriptionSchema
);
export const SubscriptionCanceled = eventType(
  "subscription.canceled",
  SubscriptionSchema
);
export const SubscriptionScheduledCancel = eventType(
  "subscription.scheduled_cancel",
  SubscriptionSchema
);
export const SubscriptionPastDue = eventType(
  "subscription.past_due",
  SubscriptionSchema
);
export const SubscriptionUnpaid = eventType(
  "subscription.unpaid",
  SubscriptionSchema
);
export const SubscriptionExpired = eventType(
  "subscription.expired",
  SubscriptionSchema
);
export const SubscriptionTrialing = eventType(
  "subscription.trialing",
  SubscriptionSchema
);
export const SubscriptionPaused = eventType(
  "subscription.paused",
  SubscriptionSchema
);
export const SubscriptionUpdate = eventType(
  "subscription.update",
  SubscriptionSchema
);
export const RefundCreated = eventType("refund.created", RefundSchema);
