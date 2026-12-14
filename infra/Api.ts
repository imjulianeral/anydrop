import * as Cloudflare from "@alchemy.run/cloudflare";
import { ALCHEMY_DEV } from "alchemy";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";

import Backend from "./Backend.ts";
import {
  BillingSecret,
  forwardCreemEvents,
  isBillingSyncPath,
} from "./billing.ts";
import { corsHeaders } from "./cors.ts";
import { ConsumeEventsLive } from "./creem/ConsumeEvents.ts";
import { apiDomain, backofficeDomain, websiteDomain } from "./domain.ts";
import { Email, MailSecret } from "./email.ts";
import { Files } from "./files.ts";
import { isMailPath, sendMail } from "./mail.ts";
import { isMediaPath, serveMedia } from "./media.ts";
import { apiDevPort } from "./ports.ts";

export default class Api extends Cloudflare.Worker<Api>()(
  "Api",
  {
    dev: { port: apiDevPort, strictPort: true },
    domain: apiDomain,
    main: import.meta.url,
    routes: [
      `${websiteDomain}/auth/*`,
      `${backofficeDomain}/auth/*`,
      "*/media/*",
      `${apiDomain}/*`,
    ].map((pattern) => ({ pattern, zoneName: websiteDomain })),
  },
  Effect.gen(function* () {
    const backends = yield* Backend;
    const files = yield* Cloudflare.R2.ReadBucket(yield* Files);
    const email = yield* Cloudflare.Email.Send(Email);
    const mailSecret = yield* MailSecret;

    if (!(yield* ALCHEMY_DEV)) {
      yield* forwardCreemEvents(
        () => backends.getByName("default"),
        yield* BillingSecret
      );
    }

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

        if (isMailPath(request.url)) {
          return yield* sendMail(email, mailSecret);
        }

        if (isBillingSyncPath(request.url)) {
          return HttpServerResponse.jsonUnsafe(
            { error: "not found" },
            { status: 404, headers }
          );
        }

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
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Cloudflare.R2.ReadBucketBinding,
        Cloudflare.Email.SendBinding,
        ConsumeEventsLive
      )
    )
  )
) {}
