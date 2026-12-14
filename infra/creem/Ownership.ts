import { Stack } from "alchemy/Stack";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";

export const ownerKeys = {
  id: "alchemy_id",
  stack: "alchemy_stack",
  stage: "alchemy_stage",
} as const;

const OWNER_PREFIX = "alchemy_";
const WEBHOOK_NAME_PREFIX = "alchemy";

export const ownerMetadata = Effect.fn(function* (id: string) {
  const stack = yield* Stack;
  const stage = yield* Stage;
  return {
    [ownerKeys.id]: id,
    [ownerKeys.stack]: stack.name,
    [ownerKeys.stage]: stage,
  };
});

export const stringMetadata = (
  metadata: Readonly<Record<string, unknown>> | null | undefined
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(metadata ?? {}).flatMap(([key, value]) =>
      Predicate.isString(value) ? [[key, value]] : []
    )
  );

export const userMetadata = (
  metadata: Readonly<Record<string, unknown>> | null | undefined
) =>
  Object.fromEntries(
    Object.entries(stringMetadata(metadata)).filter(
      ([key]) => !key.startsWith(OWNER_PREFIX)
    )
  );

export const ownsMetadata = Effect.fn(function* (
  id: string,
  metadata: Readonly<Record<string, unknown>> | null | undefined
) {
  const expected = yield* ownerMetadata(id);
  const actual = stringMetadata(metadata);
  return Object.entries(expected).every(
    ([key, value]) => actual[key] === value
  );
});

export const isStackManaged = (
  metadata: Readonly<Record<string, unknown>> | null | undefined
) => Predicate.isString(stringMetadata(metadata)[ownerKeys.stack]);

export const webhookName = Effect.fn(function* (id: string) {
  const stack = yield* Stack;
  const stage = yield* Stage;
  return `${WEBHOOK_NAME_PREFIX}/${stack.name}/${stage}/${id}`;
});

export const isManagedWebhookName = (name: string | null | undefined) =>
  name?.startsWith(`${WEBHOOK_NAME_PREFIX}/`) ?? false;
