import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { CreemCredentials } from "./Credentials.ts";

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is a class factory, not a thrown error.
export class CreemApiError extends Schema.TaggedError<CreemApiError>()(
  "CreemApiError",
  {
    operation: Schema.String,
    status: Schema.Number,
    message: Schema.String,
  }
) {}

export const isMissing = (error: CreemApiError) => error.status === 404;

const Metadata = Schema.Record(Schema.String, Schema.Unknown);

export const BillingPeriodSchema = Schema.Literals([
  "once",
  "every-day",
  "every-month",
  "every-three-months",
  "every-six-months",
  "every-year",
  "custom",
]);
export type BillingPeriod = typeof BillingPeriodSchema.Type;

export const TaxModeSchema = Schema.Literals(["inclusive", "exclusive"]);
export type TaxMode = typeof TaxModeSchema.Type;

export const TaxCategorySchema = Schema.Literals([
  "saas",
  "digital-goods-service",
  "ebooks",
]);
export type TaxCategory = typeof TaxCategorySchema.Type;

export const ProductSchema = Schema.Struct({
  id: Schema.String,
  mode: Schema.String,
  name: Schema.String,
  description: Schema.NullishOr(Schema.String),
  price: Schema.Number,
  currency: Schema.String,
  billing_type: Schema.Literals(["recurring", "onetime"]),
  billing_period: BillingPeriodSchema,
  status: Schema.Literals(["active", "archived"]),
  tax_mode: TaxModeSchema,
  tax_category: TaxCategorySchema,
  product_url: Schema.optional(Schema.String),
  default_success_url: Schema.NullishOr(Schema.String),
  metadata: Schema.NullishOr(Metadata),
  created_at: Schema.String,
});
export type ApiProduct = typeof ProductSchema.Type;

const Pagination = Schema.Struct({
  next_page: Schema.NullishOr(Schema.Number),
});

const ProductList = Schema.Struct({
  items: Schema.Array(ProductSchema),
  pagination: Pagination,
});

export const WebhookSchema = Schema.Struct({
  id: Schema.String,
  mode: Schema.String,
  name: Schema.NullishOr(Schema.String),
  url: Schema.String,
  status: Schema.Literals(["enabled", "disabled"]),
  events: Schema.Array(Schema.String),
  secret: Schema.optional(Schema.String),
});
export type ApiWebhook = typeof WebhookSchema.Type;

const WebhookList = Schema.Struct({
  items: Schema.Array(WebhookSchema),
  pagination: Pagination,
});

const WebhookSecret = Schema.Struct({ secret: Schema.String });

const ErrorBody = Schema.Struct({
  message: Schema.optional(
    Schema.Union([Schema.String, Schema.Array(Schema.String)])
  ),
});

const PAGE_SIZE = 100;
const MAX_PAGES = 100;

const errorMessage = (status: number, body: string) => {
  const parsed = Schema.decodeUnknownOption(Schema.fromJsonString(ErrorBody))(
    body
  );
  const message = parsed._tag === "Some" ? parsed.value.message : undefined;
  if (Predicate.isString(message)) {
    return message;
  }
  return message?.join("; ") ?? `HTTP ${status}`;
};

const apiError = (operation: string, status: number, message: string) =>
  new CreemApiError({ message, operation, status });

const send = <S extends Schema.Top>(
  operation: string,
  schema: S,
  request: HttpClientRequest.HttpClientRequest
) =>
  Effect.gen(function* () {
    const { apiKey, apiUrl } = yield* yield* CreemCredentials;
    const client = yield* HttpClient.HttpClient;
    const response = yield* client
      .execute(
        request.pipe(
          HttpClientRequest.prependUrl(apiUrl),
          HttpClientRequest.setHeader("x-api-key", Redacted.value(apiKey)),
          HttpClientRequest.acceptJson
        )
      )
      .pipe(Effect.mapError((cause) => apiError(operation, 0, cause.message)));

    if (response.status >= 300) {
      const body = yield* response.text.pipe(Effect.orElseSucceed(() => ""));
      return yield* apiError(
        operation,
        response.status,
        errorMessage(response.status, body)
      );
    }

    return yield* HttpClientResponse.schemaBodyJson(schema)(response).pipe(
      Effect.mapError((cause) =>
        apiError(operation, response.status, cause.message)
      )
    );
  });

interface Page<A> {
  readonly items: readonly A[];
  readonly pagination: { readonly next_page?: number | null | undefined };
}

const paged = <A>(
  fetchPage: (
    page: number
  ) => Effect.Effect<
    Page<A>,
    CreemApiError,
    CreemCredentials | HttpClient.HttpClient
  >
) =>
  Effect.gen(function* () {
    const all: A[] = [];
    let page: number | null | undefined = 1;
    for (let count = 0; page && count < MAX_PAGES; count += 1) {
      const result: Page<A> = yield* fetchPage(page);
      all.push(...result.items);
      page = result.items.length > 0 ? result.pagination.next_page : undefined;
    }
    return all;
  });

export interface ProductBody {
  name?: string;
  description?: string;
  price?: number;
  currency?: string;
  billing_type?: "recurring" | "onetime";
  billing_period?: BillingPeriod;
  tax_mode?: TaxMode;
  tax_category?: TaxCategory;
  default_success_url?: string;
  metadata?: Record<string, string>;
  status?: "active" | "archived";
}

export const createProduct = (body: ProductBody, idempotencyKey: string) =>
  send(
    "createProduct",
    ProductSchema,
    HttpClientRequest.post("/v1/products").pipe(
      HttpClientRequest.setHeader("idempotency-key", idempotencyKey),
      HttpClientRequest.bodyJsonUnsafe(body)
    )
  );

export const getProduct = (id: string) =>
  send(
    "getProduct",
    ProductSchema,
    HttpClientRequest.get(`/v1/products/${encodeURIComponent(id)}`)
  );

export const updateProduct = (id: string, body: ProductBody) =>
  send(
    "updateProduct",
    ProductSchema,
    HttpClientRequest.patch(`/v1/products/${encodeURIComponent(id)}`).pipe(
      HttpClientRequest.bodyJsonUnsafe(body)
    )
  );

export const archiveProduct = (id: string) =>
  send(
    "archiveProduct",
    ProductSchema,
    HttpClientRequest.delete(`/v1/products/${encodeURIComponent(id)}`)
  );

export const listProducts = (status?: "active" | "archived") =>
  paged((page) =>
    send(
      "listProducts",
      ProductList,
      HttpClientRequest.get("/v1/products/search").pipe(
        HttpClientRequest.setUrlParams({
          page_number: page,
          page_size: PAGE_SIZE,
          ...(status ? { status } : {}),
        })
      )
    )
  );

export interface WebhookBody {
  url?: string;
  name?: string;
  events?: readonly string[];
  status?: "enabled" | "disabled";
}

export const createWebhook = (body: WebhookBody) =>
  send(
    "createWebhook",
    WebhookSchema,
    HttpClientRequest.post("/v1/webhooks").pipe(
      HttpClientRequest.bodyJsonUnsafe({ ...body, delivery_mode: "http" })
    )
  );

export const getWebhook = (id: string) =>
  send(
    "getWebhook",
    WebhookSchema,
    HttpClientRequest.get(`/v1/webhooks/${encodeURIComponent(id)}`)
  );

export const getWebhookSecret = (id: string) =>
  send(
    "getWebhookSecret",
    WebhookSecret,
    HttpClientRequest.get(`/v1/webhooks/${encodeURIComponent(id)}/secret`)
  ).pipe(Effect.map(({ secret }) => secret));

export const updateWebhook = (id: string, body: WebhookBody) =>
  send(
    "updateWebhook",
    WebhookSchema,
    HttpClientRequest.patch(`/v1/webhooks/${encodeURIComponent(id)}`).pipe(
      HttpClientRequest.bodyJsonUnsafe(body)
    )
  );

export const deleteWebhook = (id: string) =>
  send(
    "deleteWebhook",
    Schema.Unknown,
    HttpClientRequest.delete(`/v1/webhooks/${encodeURIComponent(id)}`)
  ).pipe(Effect.asVoid);

export const listWebhooks = () =>
  paged((page) =>
    send(
      "listWebhooks",
      WebhookList,
      HttpClientRequest.get("/v1/webhooks").pipe(
        HttpClientRequest.setUrlParams({
          page_number: page,
          page_size: PAGE_SIZE,
        })
      )
    )
  );
