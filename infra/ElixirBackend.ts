import * as Cloudflare from "@alchemy.run/cloudflare";
import { ALCHEMY_DEV } from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import {
  BillingSecret,
  CreemApiKey,
  CreemApiUrl,
  CreemCatalog,
} from "./billing.ts";
import { CustomHostnamesToken, customDomainTarget } from "./customDomains.ts";
import { DatabaseUrl } from "./db.ts";
import { apiDomain, backofficeOrigin, websiteOrigin } from "./domain.ts";
import { MailSecret, mailSender } from "./email.ts";
import { FilesS3 } from "./files.ts";
import { MAIL_PATH } from "./mail.ts";
import { apiDevPort, backendPort, backofficePort } from "./ports.ts";
import { BackendSecretKeyBase, ExpireSecret } from "./secrets.ts";

const backendDir = `${import.meta.dirname}/../apps/backend`;

const optionalSecret = (name: string) =>
  Config.Redacted(name).pipe(Config.withDefault(Redacted.make("")));

const optionalString = (name: string) =>
  Config.String(name).pipe(Config.withDefault(""));

export class ElixirBackend extends Cloudflare.Container<ElixirBackend>()(
  "ElixirBackend",
  Effect.gen(function* () {
    const files = yield* FilesS3;
    const dev = yield* ALCHEMY_DEV;
    const authOrigin = dev
      ? yield* Config.String("AUTH_ORIGIN").pipe(
          Config.withDefault("http://localhost:3000")
        )
      : websiteOrigin;
    const customHostnames = dev ? undefined : yield* CustomHostnamesToken;
    const creem = dev ? undefined : yield* CreemCatalog;

    return {
      context: backendDir,
      env: {
        ALLOWED_ORIGINS: websiteOrigin,
        ALCHEMY_DEV: String(dev),
        AUTH_ORIGIN: encodeURIComponent(authOrigin),
        BACKOFFICE_ORIGIN: encodeURIComponent(
          dev ? `http://localhost:${backofficePort}` : backofficeOrigin
        ),
        BILLING_SECRET: dev ? "" : yield* BillingSecret,
        CLOUDFLARE_API_TOKEN: customHostnames?.apiToken ?? "",
        CREEM_API_KEY: dev ? "" : yield* CreemApiKey,
        CREEM_API_URL: dev ? "" : yield* CreemApiUrl,
        CREEM_PRODUCTS: creem?.products ?? "",
        CLOUDFLARE_ZONE_NAME: customHostnames?.zoneName ?? "",
        CUSTOM_DOMAIN_TARGET: customDomainTarget,
        DATABASE_URL: yield* DatabaseUrl,
        EXPIRE_SECRET: (yield* ExpireSecret).text,
        GITHUB_CLIENT_ID: yield* optionalString("GITHUB_CLIENT_ID"),
        GITHUB_CLIENT_SECRET: yield* optionalSecret("GITHUB_CLIENT_SECRET"),
        GOOGLE_CLIENT_ID: yield* optionalString("GOOGLE_CLIENT_ID"),
        GOOGLE_CLIENT_SECRET: yield* optionalSecret("GOOGLE_CLIENT_SECRET"),
        MAIL_ENDPOINT: `${dev ? `http://localhost:${apiDevPort}` : `https://${apiDomain}`}${MAIL_PATH}`,
        MAIL_FROM: `Phemera <${mailSender}>`,
        MAIL_SECRET: yield* MailSecret,
        MALWARE_BAZAAR_AUTH_KEY: yield* optionalSecret(
          "MALWARE_BAZAAR_AUTH_KEY"
        ),
        PHX_SERVER: "true",
        PORT: String(backendPort),
        R2_ACCESS_KEY_ID: files.credentials.accessKeyId,
        R2_BUCKET: files.bucket,
        R2_ENDPOINT: files.endpoint,
        R2_SECRET_ACCESS_KEY: files.credentials.secretAccessKey,
        SECRET_KEY_BASE: (yield* BackendSecretKeyBase).text,
        WEB_RISK_API_KEY: yield* optionalSecret("WEB_RISK_API_KEY"),
      },
      instanceType: "standard-1" as const,
      instances: 1,
      maxInstances: 1,
      observability: { logs: { enabled: true } },
      ports: [{ name: "http", port: backendPort }],
    };
  })
) {}
