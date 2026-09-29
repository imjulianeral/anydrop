import * as Cloudflare from "alchemy/Cloudflare";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/unstable/http/HttpServerRequest";
import * as HttpServerResponse from "effect/unstable/http/HttpServerResponse";

import Backend from "./Backend.ts";
import { corsHeaders } from "./cors.ts";
import { apiDomain, websiteDomain } from "./domain.ts";
import { Files } from "./files.ts";
import { isMediaPath, serveMedia } from "./media.ts";
import { apiDevPort } from "./ports.ts";

export default class Api extends Cloudflare.Worker<Api>()(
  "Api",
  {
    dev: { port: apiDevPort, strictPort: true },
    domain: apiDomain,
    main: import.meta.url,
    // Serves auth on the website's origin so the session cookie stays
    // first-party, and link page images so the site's CSP allows them.
    // Zone routes run ahead of the website's custom domain.
    routes: ["auth", "media"].map((path) => ({
      pattern: `${websiteDomain}/${path}/*`,
      zoneName: websiteDomain,
    })),
  },
  Effect.gen(function* () {
    const backends = yield* Backend;
    const files = yield* Cloudflare.R2.ReadBucket(yield* Files);

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest;
        const headers = corsHeaders(
          request.headers.origin,
          request.originalUrl
        );

        if (request.method === "OPTIONS") {
          return HttpServerResponse.empty({ status: 204, headers });
        }

        // Link page images come straight from the bucket, never the backend.
        if (isMediaPath(request.url)) {
          return yield* serveMedia(files, request.url, request.method).pipe(
            Effect.orElseSucceed(() =>
              HttpServerResponse.jsonUnsafe(
                { error: "Image temporarily unavailable." },
                { status: 503, headers: { "Retry-After": "5" } }
              )
            )
          );
        }

        return yield* backends
          .getByName("default")
          .fetch(request)
          .pipe(
            Effect.map((response) =>
              response.status === 101
                ? response
                : HttpServerResponse.setHeaders(response, headers)
            ),
            // JSON in the `{ error }` shape the web app shows, so a restart
            // reads as an outage instead of a failed action.
            Effect.orElseSucceed(() =>
              HttpServerResponse.jsonUnsafe(
                {
                  error:
                    "Phemera is temporarily unavailable. Try again in a moment.",
                },
                { status: 503, headers: { ...headers, "Retry-After": "5" } }
              )
            )
          );
      }),
    };
  }).pipe(Effect.provide(Cloudflare.R2.ReadBucketBinding))
) {}
