import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Planetscale from "@alchemy.run/planetscale";
import * as Alchemy from "alchemy";
import { ALCHEMY_DEV } from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import Api from "./infra/Api.ts";
import { providers as creemProviders } from "./infra/creem/Providers.ts";
import { CustomDomainOrigin, websiteZoneId } from "./infra/customDomains.ts";
import { LocalPostgres } from "./infra/db.ts";
import { backofficeDomain, websiteDomain } from "./infra/domain.ts";
import { PrivacyMail, mailDomain } from "./infra/email.ts";
import { Files } from "./infra/files.ts";
import { backofficePort, websitePort } from "./infra/ports.ts";

const webDir = `${import.meta.dirname}/apps/web`;
const backofficeDir = `${import.meta.dirname}/apps/backoffice`;

export default Alchemy.Stack(
  "AnyShare",
  {
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      Docker.providers(),
      Planetscale.providers(),
      creemProviders()
    ),
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const dev = yield* ALCHEMY_DEV;
    if (dev) {
      yield* LocalPostgres;
    }

    const api = yield* Api;
    if (!dev) {
      yield* Cloudflare.Email.SendingSubdomain("MailDomain", {
        name: mailDomain,
        zoneId: yield* websiteZoneId,
      });
      yield* CustomDomainOrigin;
      yield* PrivacyMail;
    }
    const files = yield* Files;
    const website = yield* Cloudflare.Website.Vite("Website", {
      assets: {
        htmlHandling: "auto-trailing-slash",
        notFoundHandling: "single-page-application",
      },
      dev: { port: websitePort },
      domain: { name: websiteDomain, redirects: [`www.${websiteDomain}`] },
      env: {
        VITE_API_URL: api.url.as<string>(),
        VITE_WEBSITE_ORIGIN: dev
          ? `http://localhost:${websitePort}`
          : `https://${websiteDomain}`,
      },
      rootDir: webDir,
      routes: [{ pattern: "*/*", zoneName: websiteDomain }],
    });

    const backoffice = yield* Cloudflare.Website.Vite("Backoffice", {
      assets: { notFoundHandling: "single-page-application" },
      dev: { port: backofficePort },
      domain: backofficeDomain,
      rootDir: backofficeDir,
      routes: [{ pattern: `${backofficeDomain}/*`, zoneName: websiteDomain }],
      workersDev: false,
    });

    return {
      apiUrl: api.url,
      backofficeUrl: backoffice.url,
      filesBucket: files.bucketName,
      websiteUrl: website.url,
    };
  })
);
