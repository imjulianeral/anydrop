import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";

import { websiteDomain } from "./domain.ts";
import { Files } from "./files.ts";

export const customDomainTarget = `cname.${websiteDomain}`;

export const websiteZoneId = Effect.gen(function* () {
  const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
  return yield* Cloudflare.Zone.resolveZoneId({
    accountId,
    hostname: websiteDomain,
    zone: websiteDomain,
  }).pipe(Effect.orDie);
});

export const CustomDomainOrigin = Effect.gen(function* () {
  const zoneId = yield* websiteZoneId;
  const record = yield* Cloudflare.DNS.Record("CustomDomainTarget", {
    content: "100::",
    name: customDomainTarget,
    proxied: true,
    type: "AAAA",
    zoneId,
  });
  return yield* Cloudflare.CustomHostname.FallbackOrigin(
    "CustomDomainFallback",
    { origin: record.name, zoneId }
  );
});

export const CustomHostnamesToken = Effect.gen(function* () {
  const files = yield* Files;
  const token = yield* Cloudflare.ApiToken.AccountApiToken(
    "CustomHostnamesToken",
    {
      accountId: files.accountId,
      policies: [
        {
          effect: "allow",
          permissionGroups: ["SSL and Certificates Write", "Zone Read"],
          resources: files.accountId.pipe(
            Output.map((accountId) => ({
              [`com.cloudflare.api.account.${accountId}`]: {
                "com.cloudflare.api.account.zone.*": "*",
              },
            }))
          ),
        },
      ],
    }
  );
  return { apiToken: token.value, zoneName: websiteDomain };
});
