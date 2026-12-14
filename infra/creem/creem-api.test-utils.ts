import { noopSession } from "alchemy/Report";
import { Stack } from "alchemy/Stack";
import { Stage } from "alchemy/Stage";
import * as Layer from "effect/Layer";
import { http, HttpResponse } from "msw";
import type { SetupServer } from "msw/node";

import { fromApiKey } from "./Credentials.ts";
import { providersWith } from "./Providers.ts";

export const CREEM_TEST_KEY = "creem_test_phemera";

export const STAGE = "test";

export const deployedBy = (stack: string, apiKey = CREEM_TEST_KEY) =>
  providersWith(fromApiKey(apiKey)).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(Stack, {
          actions: {},
          bindings: {},
          name: stack,
          resources: {},
          stage: STAGE,
        }),
        Layer.succeed(Stage, STAGE)
      )
    )
  );

export const lifecycle = (id: string, instanceId = `${id}-instance`) => ({
  bindings: [],
  fqn: id,
  id,
  instanceId,
  session: noopSession,
});

const API = "https://test-api.creem.io/v1";
const START = Date.UTC(2026, 10, 1);
const DEFAULT_PAGE_SIZE = 10;

interface StoredProduct {
  id: string;
  mode: "test";
  object: "product";
  name: string;
  description: string;
  price: number;
  currency: string;
  billing_type: "recurring" | "onetime";
  billing_period: string;
  status: "active" | "archived";
  tax_mode: "inclusive" | "exclusive";
  tax_category: "saas" | "digital-goods-service" | "ebooks";
  product_url: string;
  default_success_url: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface StoredWebhook {
  id: string;
  mode: "test";
  object: "webhook";
  store_id: string;
  name: string | null;
  url: string;
  delivery_mode: "http";
  status: "enabled" | "disabled";
  events: string[];
  secret: string;
}

const PRODUCT_FIELDS = [
  "name",
  "description",
  "price",
  "currency",
  "billing_type",
  "billing_period",
  "tax_mode",
  "tax_category",
  "default_success_url",
  "metadata",
] as const;

const UPDATABLE_PRODUCT_FIELDS = new Set<string>([
  ...PRODUCT_FIELDS.filter((field) => field !== "tax_category"),
  "status",
]);

const notFound = (what: string) =>
  HttpResponse.json(
    { message: `${what} not found`, trace_id: "trace_test" },
    { status: 404 }
  );

const badRequest = (message: string) =>
  HttpResponse.json(
    { message: [message], trace_id: "trace_test" },
    { status: 400 }
  );

const page = <A>(items: A[], url: URL) => {
  const size = Number(url.searchParams.get("page_size") ?? DEFAULT_PAGE_SIZE);
  const current = Number(url.searchParams.get("page_number") ?? 1);
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  return {
    items: items.slice((current - 1) * size, current * size),
    pagination: {
      current_page: current,
      next_page: current < totalPages ? current + 1 : null,
      prev_page: current > 1 ? current - 1 : null,
      total_pages: totalPages,
      total_records: items.length,
    },
  };
};

interface Incoming {
  readonly headers: { get: (name: string) => string | null };
  readonly method: string;
  readonly url: string;
}

const authorized = (request: Incoming) =>
  request.headers.get("x-api-key") === CREEM_TEST_KEY;

const unauthorized = () =>
  HttpResponse.json(
    { message: "Unauthorized", trace_id: "trace_test" },
    { status: 401 }
  );

const withoutSecret = ({ secret: _secret, ...webhook }: StoredWebhook) =>
  webhook;

export const serveCreemApi = (
  server: SetupServer,
  { pageSize }: { pageSize?: number } = {}
) => {
  const products = new Map<string, StoredProduct>();
  const webhooks = new Map<string, StoredWebhook>();
  const idempotent = new Map<string, string>();
  const writes: string[] = [];
  let sequence = 0;

  const stamp = () => {
    sequence += 1;
    return new Date(START + sequence * 1000).toISOString();
  };
  const nextId = (prefix: string) =>
    `${prefix}_${(sequence + 1).toString().padStart(6, "0")}`;

  const record = (request: Incoming) => {
    const url = new URL(request.url);
    writes.push(`${request.method} ${url.pathname}`);
  };

  const listUrl = (request: Incoming) => {
    const url = new URL(request.url);
    if (pageSize !== undefined) {
      url.searchParams.set("page_size", String(pageSize));
    }
    return url;
  };

  server.use(
    http.all(`${API}/*`, ({ request }) =>
      authorized(request) ? undefined : unauthorized()
    ),

    http.get(`${API}/products/search`, ({ request }) => {
      const url = listUrl(request);
      const status = url.searchParams.get("status");
      const matching = [...products.values()].filter(
        (product) => status === null || product.status === status
      );
      return HttpResponse.json(page(matching, url));
    }),

    http.post(`${API}/products`, async ({ request }) => {
      record(request);
      const key = request.headers.get("idempotency-key");
      const repeated = key ? idempotent.get(key) : undefined;
      if (repeated) {
        return HttpResponse.json(products.get(repeated));
      }
      const body = (await request.json()) as Record<string, unknown>;
      for (const field of [
        "name",
        "description",
        "price",
        "currency",
        "billing_type",
      ]) {
        if (body[field] === undefined) {
          return badRequest(`${field} should not be empty`);
        }
      }
      const id = nextId("prod");
      const createdAt = stamp();
      const product: StoredProduct = {
        billing_period: String(body.billing_period ?? "once"),
        billing_type: body.billing_type as StoredProduct["billing_type"],
        created_at: createdAt,
        currency: String(body.currency),
        default_success_url:
          (body.default_success_url as string | undefined) ?? null,
        description: String(body.description),
        id,
        metadata:
          (body.metadata as Record<string, unknown> | undefined) ?? null,
        mode: "test",
        name: String(body.name),
        object: "product",
        price: Number(body.price),
        product_url: `https://creem.io/test/payment/${id}`,
        status: "active",
        tax_category:
          (body.tax_category as StoredProduct["tax_category"]) ?? "saas",
        tax_mode: (body.tax_mode as StoredProduct["tax_mode"]) ?? "exclusive",
        updated_at: createdAt,
      };
      products.set(id, product);
      if (key) {
        idempotent.set(key, id);
      }
      return HttpResponse.json(product);
    }),

    http.get(`${API}/products/:id`, ({ params }) => {
      const product = products.get(String(params.id));
      return product ? HttpResponse.json(product) : notFound("Product");
    }),

    http.patch(`${API}/products/:id`, async ({ params, request }) => {
      record(request);
      const product = products.get(String(params.id));
      if (!product) {
        return notFound("Product");
      }
      const body = (await request.json()) as Record<string, unknown>;
      const unknown = Object.keys(body).filter(
        (field) => !UPDATABLE_PRODUCT_FIELDS.has(field)
      );
      if (unknown.length > 0) {
        return badRequest(`property ${unknown.join(", ")} should not exist`);
      }
      const updated = {
        ...product,
        ...body,
        updated_at: stamp(),
      } as StoredProduct;
      products.set(product.id, updated);
      return HttpResponse.json(updated);
    }),

    http.delete(`${API}/products/:id`, ({ params, request }) => {
      record(request);
      const product = products.get(String(params.id));
      if (!product) {
        return notFound("Product");
      }
      const archived = {
        ...product,
        status: "archived" as const,
        updated_at: stamp(),
      };
      products.set(product.id, archived);
      return HttpResponse.json(archived);
    }),

    http.get(`${API}/webhooks`, ({ request }) =>
      HttpResponse.json(
        page([...webhooks.values()].map(withoutSecret), listUrl(request))
      )
    ),

    http.post(`${API}/webhooks`, async ({ request }) => {
      record(request);
      const body = (await request.json()) as Record<string, unknown>;
      if (typeof body.url !== "string" || !body.url.startsWith("https://")) {
        return badRequest("url must be an HTTPS URL");
      }
      const id = nextId("wh");
      stamp();
      const webhook: StoredWebhook = {
        delivery_mode: "http",
        events: (body.events as string[] | undefined) ?? [],
        id,
        mode: "test",
        name: (body.name as string | undefined) ?? null,
        object: "webhook",
        secret: `whsec_${id}`,
        status: "enabled",
        store_id: "sto_test",
        url: body.url,
      };
      webhooks.set(id, webhook);
      return HttpResponse.json(webhook);
    }),

    http.get(`${API}/webhooks/:id/secret`, ({ params }) => {
      const webhook = webhooks.get(String(params.id));
      return webhook
        ? HttpResponse.json({ secret: webhook.secret })
        : notFound("Webhook");
    }),

    http.get(`${API}/webhooks/:id`, ({ params }) => {
      const webhook = webhooks.get(String(params.id));
      return webhook
        ? HttpResponse.json(withoutSecret(webhook))
        : notFound("Webhook");
    }),

    http.patch(`${API}/webhooks/:id`, async ({ params, request }) => {
      record(request);
      const webhook = webhooks.get(String(params.id));
      if (!webhook) {
        return notFound("Webhook");
      }
      const body = (await request.json()) as Partial<StoredWebhook>;
      const updated = { ...webhook, ...body };
      webhooks.set(webhook.id, updated);
      return HttpResponse.json(withoutSecret(updated));
    }),

    http.delete(`${API}/webhooks/:id`, ({ params, request }) => {
      record(request);
      return webhooks.delete(String(params.id))
        ? HttpResponse.json({ id: params.id, deleted: true })
        : notFound("Webhook");
    })
  );

  return { products, webhooks, writes };
};
