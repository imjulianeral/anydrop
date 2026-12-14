import type * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const MEDIA_PATH = new RegExp(
  `^/media/(?<key>link-designs/${UUID}/(?:logo|background_image)/${UUID})$`,
  "u"
);

export const mediaKey = (url: string): string | null =>
  MEDIA_PATH.exec(new URL(url, "http://media.invalid").pathname)?.groups?.key ??
  null;

export const isMediaPath = (url: string) =>
  new URL(url, "http://media.invalid").pathname.startsWith("/media/");

const IMAGE_HEADERS = {
  "Cache-Control": "public, max-age=31536000, immutable",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-site",
  "X-Content-Type-Options": "nosniff",
};

const notFound = () =>
  HttpServerResponse.jsonUnsafe(
    { error: "not found" },
    { status: 404, headers: { "Cache-Control": "no-store" } }
  );

export const serveMedia = (
  bucket: Cloudflare.R2.ReadBucketClient,
  url: string,
  method: string
) => {
  const key = mediaKey(url);
  if (!key || !(method === "GET" || method === "HEAD")) {
    return Effect.succeed(notFound());
  }
  return bucket.get(key).pipe(
    Effect.map((object) => {
      if (!object) {
        return notFound();
      }
      const headers = {
        ...IMAGE_HEADERS,
        "Content-Type":
          object.httpMetadata?.contentType ?? "application/octet-stream",
        ETag: object.httpEtag,
      };
      return method === "HEAD"
        ? HttpServerResponse.empty({ status: 200, headers })
        : HttpServerResponse.stream(object.body, { headers });
    })
  );
};
