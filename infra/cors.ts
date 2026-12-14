import { websiteOrigin } from "./domain.ts";

const knownOrigins = new Set([
  "http://127.0.0.1:3000",
  "http://localhost:3000",
  websiteOrigin,
]);

const workersDevOrigin =
  /^https:\/\/anyshare-website(?:-[\w-]+)?\.[\w.-]+\.workers\.dev$/u;

const publicLinkPath =
  /^\/api\/v1\/short_links\/[A-Za-z0-9]+(?:\/unlock|\/download)?$/u;

const isPublicLinkPath = (requestUrl: string) => {
  try {
    return publicLinkPath.test(new URL(requestUrl).pathname);
  } catch {
    return false;
  }
};

const allowOrigin = (origin = "", requestUrl = "") => {
  if (isPublicLinkPath(requestUrl)) {
    return "*";
  }
  return knownOrigins.has(origin) || workersDevOrigin.test(origin)
    ? origin
    : "http://localhost:3000";
};

export const corsHeaders = (
  origin: string | undefined,
  requestUrl = ""
): Record<string, string> => ({
  "Access-Control-Allow-Origin": allowOrigin(origin, requestUrl),
  "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD",
  "Access-Control-Allow-Headers": "Authorization,Content-Type",
  "Access-Control-Expose-Headers": "Authorization",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  ...(requestUrl.startsWith("https:")
    ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
    : {}),
});
