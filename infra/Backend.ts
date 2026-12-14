import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import { HttpServerRequest } from "effect/http/HttpServerRequest";

import { ElixirBackend } from "./ElixirBackend.ts";
import { backendPort } from "./ports.ts";

export default class Backend extends Cloudflare.DurableObject<Backend>()(
  "Backend",
  Effect.gen(function* () {
    const backend = yield* ElixirBackend;

    return Effect.gen(function* () {
      const start = backend.start({ enableInternet: true });
      const { fetch } = yield* backend.getTcpPort(backendPort);

      return {
        fetch: Effect.gen(function* () {
          const request = yield* HttpServerRequest;
          yield* start;
          return yield* fetch(request);
        }),
      };
    });
  })
) {}
