import { ignoreFailure } from "../src/lib/best-effort.ts";
import { storeShare } from "../src/lib/share-target.ts";
/// <reference lib="webworker" />
import { routeRequest } from "../src/lib/sw-routing.ts";

declare const self: ServiceWorkerGlobalScope;
declare const __PRECACHE__: { version: string; urls: string[] };

const precache = __PRECACHE__;
const SHELL_CACHE = `phemera-shell-${precache.version}`;
const precached = new Set(precache.urls);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await cache.addAll(
        precache.urls.map((url) => new Request(url, { cache: "reload" }))
      );
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(
            (name) => name.startsWith("phemera-shell-") && name !== SHELL_CACHE
          )
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const route = routeRequest(event.request, self.location.origin, precached);
  if (route === "share") {
    event.respondWith(receiveShare(event.request));
  } else if (route === "navigate") {
    event.respondWith(navigate(event.request));
  } else if (route === "asset") {
    event.respondWith(cacheFirst(event.request));
  }
});

const receiveShare = async (request: Request) => {
  await request.formData().then(storeShare).catch(ignoreFailure);
  return Response.redirect("/", 303);
};

const navigate = async (request: Request) => {
  try {
    return await fetch(request);
  } catch (error) {
    const shell = await caches.match("/", { cacheName: SHELL_CACHE });
    if (shell) {
      return shell;
    }
    throw error;
  }
};

const cacheFirst = async (request: Request) => {
  const cached = await caches.match(request, { cacheName: SHELL_CACHE });
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok && new URL(request.url).pathname.startsWith("/assets/")) {
    const cache = await caches.open(SHELL_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
};
