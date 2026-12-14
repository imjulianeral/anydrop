import { Unowned } from "alchemy/AdoptPolicy";
import { isResolved } from "alchemy/Diff";
import * as Provider from "alchemy/Provider";
import { Resource } from "alchemy/Resource";
import * as Effect from "effect/Effect";

import type {
  ApiProduct,
  BillingPeriod,
  ProductBody,
  TaxCategory,
  TaxMode,
} from "./Api.ts";
import {
  archiveProduct,
  createProduct,
  getProduct,
  isMissing,
  listProducts,
  updateProduct,
} from "./Api.ts";
import {
  isStackManaged,
  ownerMetadata,
  ownsMetadata,
  stringMetadata,
  userMetadata,
} from "./Ownership.ts";
import type { Providers } from "./Providers.ts";

export interface ProductProps {
  name: string;
  description: string;
  price: number;
  currency: "USD" | "EUR";
  billingPeriod: Exclude<BillingPeriod, "custom">;
  taxMode?: TaxMode;
  taxCategory?: TaxCategory;
  defaultSuccessUrl?: string;
  metadata?: Record<string, string>;
}

export interface ProductAttributes {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  billingPeriod: BillingPeriod;
  taxMode: TaxMode;
  taxCategory: TaxCategory;
  defaultSuccessUrl: string | undefined;
  metadata: Record<string, string>;
  status: "active" | "archived";
  mode: string;
  url: string | undefined;
  createdAt: string;
}

export interface ProductLookup {
  id: string;
}

export type ProductResource = Resource<
  "Creem.Product",
  ProductProps,
  ProductAttributes,
  never,
  Providers,
  ProductLookup
>;

export const Product = Resource<ProductResource>("Creem.Product");

const toAttributes = (product: ApiProduct): ProductAttributes => ({
  billingPeriod: product.billing_period,
  createdAt: product.created_at,
  currency: product.currency,
  defaultSuccessUrl: product.default_success_url || undefined,
  description: product.description ?? "",
  id: product.id,
  metadata: userMetadata(product.metadata),
  mode: product.mode,
  name: product.name,
  price: product.price,
  status: product.status,
  taxCategory: product.tax_category,
  taxMode: product.tax_mode,
  url: product.product_url,
});

const byId = (id: string) =>
  getProduct(id).pipe(
    Effect.catchIf(isMissing, () => Effect.succeed(undefined))
  );

const findOwned = Effect.fn(function* (logicalId: string) {
  const products = yield* listProducts();
  const owned: ApiProduct[] = [];
  for (const product of products) {
    if (yield* ownsMetadata(logicalId, product.metadata)) {
      owned.push(product);
    }
  }
  return owned.toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0];
});

const observe = Effect.fn(function* (logicalId: string, productId?: string) {
  const known = productId ? yield* byId(productId) : undefined;
  return known ?? (yield* findOwned(logicalId));
});

const desiredBody = Effect.fn(function* (id: string, news: ProductProps) {
  return {
    billing_period: news.billingPeriod,
    billing_type: news.billingPeriod === "once" ? "onetime" : "recurring",
    currency: news.currency,
    description: news.description,
    metadata: { ...news.metadata, ...(yield* ownerMetadata(id)) },
    name: news.name,
    price: news.price,
    ...(news.taxMode ? { tax_mode: news.taxMode } : {}),
    ...(news.defaultSuccessUrl
      ? { default_success_url: news.defaultSuccessUrl }
      : {}),
  } satisfies ProductBody;
});

const drift = (current: ApiProduct, desired: ProductBody): ProductBody => {
  const live = stringMetadata(current.metadata);
  const metadataDrifted = Object.entries(desired.metadata ?? {}).some(
    ([key, value]) => live[key] !== value
  );
  return {
    ...(current.name === desired.name ? {} : { name: desired.name }),
    ...((current.description ?? "") === desired.description
      ? {}
      : { description: desired.description }),
    ...(current.price === desired.price ? {} : { price: desired.price }),
    ...(current.currency.toUpperCase() === desired.currency
      ? {}
      : { currency: desired.currency }),
    ...(current.billing_period === desired.billing_period
      ? {}
      : {
          billing_period: desired.billing_period,
          billing_type: desired.billing_type,
        }),
    ...(desired.tax_mode === undefined || current.tax_mode === desired.tax_mode
      ? {}
      : { tax_mode: desired.tax_mode }),
    ...(desired.default_success_url === undefined ||
    current.default_success_url === desired.default_success_url
      ? {}
      : { default_success_url: desired.default_success_url }),
    ...(metadataDrifted ? { metadata: desired.metadata } : {}),
    ...(current.status === "active" ? {} : { status: "active" }),
  };
};

export const ProductProvider = () =>
  Provider.succeed(Product, {
    stables: ["id", "createdAt", "mode"],

    diff: ({ news, olds }) =>
      Effect.sync(() => {
        const taxCategoryChanged =
          isResolved(news) &&
          news.taxCategory !== undefined &&
          olds?.taxCategory !== undefined &&
          news.taxCategory !== olds.taxCategory;
        return taxCategoryChanged
          ? ({ action: "replace" } as const)
          : undefined;
      }),

    lookup: Effect.fn(function* ({ id }) {
      const product = yield* byId(id);
      return product ? toAttributes(product) : undefined;
    }),

    read: Effect.fn(function* ({ id, output }) {
      const product = yield* observe(id, output?.id);
      if (!product) {
        return;
      }
      const attributes = toAttributes(product);
      return (yield* ownsMetadata(id, product.metadata))
        ? attributes
        : Unowned(attributes);
    }),

    list: Effect.fn(function* () {
      const products = yield* listProducts("active");
      return products
        .filter((product) => isStackManaged(product.metadata))
        .map(toAttributes);
    }),

    reconcile: Effect.fn(function* ({ id, news, output, instanceId }) {
      const desired = yield* desiredBody(id, news);

      const current =
        (yield* observe(id, output?.id)) ??
        (yield* createProduct(
          {
            ...desired,
            ...(news.taxCategory ? { tax_category: news.taxCategory } : {}),
          },
          `alchemy-product-${instanceId}`
        ));

      const changes = drift(current, desired);
      if (Object.keys(changes).length === 0) {
        return toAttributes(current);
      }
      return toAttributes(yield* updateProduct(current.id, changes));
    }),

    delete: Effect.fn(function* ({ output }) {
      yield* archiveProduct(output.id).pipe(
        Effect.catchIf(isMissing, () => Effect.void)
      );
    }),
  });
