import { lazyCredentials } from "alchemy/Auth/Resolve";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { CREEM_AUTH_PROVIDER_NAME, apiUrlForKey } from "./AuthProvider.ts";
import type { CreemResolvedCredentials } from "./AuthProvider.ts";

export interface CreemClientConfig {
  readonly apiKey: Redacted.Redacted<string>;
  readonly apiUrl: string;
}

export class CreemCredentials extends Context.Service<
  CreemCredentials,
  Effect.Effect<CreemClientConfig>
>()("Creem/Credentials") {}

export const fromAuthProvider = () =>
  Layer.effect(
    CreemCredentials,
    lazyCredentials<CreemResolvedCredentials>()(
      CREEM_AUTH_PROVIDER_NAME,
      (creds): CreemClientConfig => ({
        apiKey: creds.apiKey,
        apiUrl: creds.apiUrl,
      })
    ).pipe(Effect.map(Effect.orDie))
  );

export const fromApiKey = (apiKey: string, apiUrl?: string) =>
  Layer.succeed(
    CreemCredentials,
    Effect.succeed({
      apiKey: Redacted.make(apiKey),
      apiUrl: apiUrlForKey(apiKey, apiUrl),
    })
  );
