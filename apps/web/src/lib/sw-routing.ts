export type SwRoute = "share" | "navigate" | "asset" | "network";

export const SHARE_TARGET_PATH = "/share-target";

const networkOnlyPrefixes = [
  "/api/",
  "/auth/",
  "/media/",
  "/cable",
  "/dev/",
  "/link-preview",
];

export const routeRequest = (
  request: { method: string; url: string; mode: string },
  origin: string,
  precached: ReadonlySet<string>
): SwRoute => {
  const url = new URL(request.url);
  if (url.origin !== origin) {
    return "network";
  }
  const path = url.pathname;
  if (request.method === "POST" && path === SHARE_TARGET_PATH) {
    return "share";
  }
  if (
    request.method !== "GET" ||
    networkOnlyPrefixes.some((prefix) => path.startsWith(prefix))
  ) {
    return "network";
  }
  if (request.mode === "navigate") {
    return "navigate";
  }
  if (path.startsWith("/assets/") || precached.has(path)) {
    return "asset";
  }
  return "network";
};
