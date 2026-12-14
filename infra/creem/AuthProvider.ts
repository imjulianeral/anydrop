import { getEnv, getEnvRedactedRequired } from "alchemy/Auth/Env";
import {
  makeStoredAuthProvider,
  storedSecret,
  storedValueText,
} from "alchemy/Auth/StoredAuthProvider";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

export const CREEM_AUTH_PROVIDER_NAME = "Creem";
export const CREEM_API_KEY_ENV = "CREEM_API_KEY";
export const CREEM_API_URL_ENV = "CREEM_API_URL";

export const CREEM_LIVE_API_URL = "https://api.creem.io";
export const CREEM_TEST_API_URL = "https://test-api.creem.io";

export const apiUrlForKey = (apiKey: string, override?: string) => {
  if (override && override.length > 0) {
    return override;
  }
  return apiKey.startsWith("creem_test_")
    ? CREEM_TEST_API_URL
    : CREEM_LIVE_API_URL;
};

export interface CreemResolvedCredentials {
  type: "apiKey";
  apiKey: Redacted.Redacted<string>;
  apiUrl: string;
  source: { type: "stored" | "env"; details?: string };
}

export const CreemAuth = makeStoredAuthProvider<CreemResolvedCredentials>({
  provider: CREEM_AUTH_PROVIDER_NAME,
  fields: [
    { name: "apiKey", label: "Creem API key", secret: true },
    {
      name: "apiUrl",
      label: "Creem API URL",
      optional: true,
      placeholder: CREEM_LIVE_API_URL,
    },
  ],
  toResolved: (values) => {
    const apiKey = storedSecret(values.apiKey) ?? Redacted.make("");
    return {
      type: "apiKey",
      apiKey,
      apiUrl: apiUrlForKey(
        Redacted.value(apiKey),
        storedValueText(values.apiUrl)
      ),
      source: { type: "stored" },
    };
  },
  readEnvironment: Effect.all({
    apiKey: getEnvRedactedRequired(CREEM_API_KEY_ENV),
    apiUrl: getEnv(CREEM_API_URL_ENV),
  }).pipe(
    Effect.map(({ apiKey, apiUrl }) => ({
      type: "apiKey" as const,
      apiKey,
      apiUrl: apiUrlForKey(Redacted.value(apiKey), apiUrl),
      source: { type: "env" as const, details: CREEM_API_KEY_ENV },
    }))
  ),
  environment: [
    { name: CREEM_API_KEY_ENV, required: true, secret: true },
    { name: CREEM_API_URL_ENV, required: false },
  ],
}).layer;
