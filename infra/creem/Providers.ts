import { CredentialsStoreLive } from "alchemy/Auth/Credentials";
import { ProfileStoreLive } from "alchemy/Auth/Profile";
import * as Provider from "alchemy/Provider";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";

import { CreemAuth } from "./AuthProvider.ts";
import { fromAuthProvider } from "./Credentials.ts";
import type { CreemCredentials } from "./Credentials.ts";
import { Product, ProductProvider } from "./Product.ts";
import { Webhook, WebhookProvider } from "./Webhook.ts";

export class Providers extends Provider.ProviderCollection<Providers>()(
  "Creem"
) {}

const collection = () =>
  Layer.effect(Providers, Provider.collection([Product, Webhook])).pipe(
    Layer.provide(Layer.mergeAll(ProductProvider(), WebhookProvider()))
  );

export const providers = () =>
  collection().pipe(
    Layer.provideMerge(fromAuthProvider()),
    Layer.provideMerge(CreemAuth),
    Layer.provideMerge(ProfileStoreLive),
    Layer.provideMerge(CredentialsStoreLive),
    Layer.provideMerge(FetchHttpClient.layer),
    Layer.orDie
  );

export const providersWith = (credentials: Layer.Layer<CreemCredentials>) =>
  collection().pipe(
    Layer.provideMerge(credentials),
    Layer.provideMerge(FetchHttpClient.layer)
  );
