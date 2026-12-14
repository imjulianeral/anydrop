# ADR 0015: Web build: SEO, pre-rendering and the service worker

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Public pages are pre-rendered for crawlers, and a hand-built service worker makes the app installable and offline-capable without caching private data.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/build/seo.ts`

- **`renderHeadTags`**: * * The tags as static HTML. Each carries `data-seo`, so the app removes them * before its router takes over the head (src/main.tsx).
- **`json`**: `<` escaped so the JSON can never close the script element.
- **`seo`**: * * Search and share metadata in the built HTML, for crawlers and link previews * that don't run JavaScript: * * - `index.html`, the app shell, gets the home page's tags without a * canonical URL, since it also answers every client-side route; * - `about.html` and `security.html` get their own tags and their content * rendered in, which Cloudflare serves for `/about` and `/security`; * - `robots.txt` and `sitemap.xml` list the public pages. * * Page data comes from src/lib/seo.ts, the same source the routes use.
- **`server`**: A throwaway server loads the pages and their data the way the app does: TSX, `#/` imports and all.

### `apps/web/build/service-worker.ts`

- **`precacheManifest`**: * * What the service worker caches on install: the app page, every emitted * build file (hashed, so safe to keep) and the shell's public files. The * version changes whenever any of their contents does, which makes browsers * install the new worker.
- **`serviceWorker`**: * * Builds sw/sw.ts as /sw.js and fills in its precache list. The worker gets a * build of its own (one IIFE with everything inlined) because the app's code * splitting would otherwise move modules it shares with the page into chunks * a service worker can't load. It's registered from the site root so it * controls every page.

### `apps/web/src/components/pwa.tsx`

- **`PwaUpdateIsland`**: * * Offers a waiting new version on the island. Switching reloads the page, so * the person chooses when (an upload in progress would otherwise be cut off).

### `apps/web/src/lib/link-preview.ts`

- **`LINK_PREVIEW_PATH`**: * * The link page editor previews a draft design by framing this route at a * phone or desktop size, so the page's own breakpoints decide its layout. * `public/_headers` lets this path, and only this path, be framed by the site.

### `apps/web/src/lib/pwa.ts`

- **`void check();`**: Browsers throttle their own checks, so look for a new version on every load, then hourly and whenever the app comes back to the foreground.

### `apps/web/src/lib/seo.ts`

- **`SITE_NAME`**: * * Search and share metadata for the public pages. Routes read it through * TanStack Router's `head` (see `pageHead`), and the build writes the same * tags into static HTML for crawlers and link previews that don't run * JavaScript (build/seo.ts). Keep it free of browser-only imports: the build * loads it in Node.
- **`privateHead`**: * * Pages that must stay out of search results: shared links, invitations and * internal previews. Shared links carry their key in the URL fragment, but * their codes still shouldn't be listed anywhere.

### `apps/web/src/lib/sw-routing.ts`

- **`SwRoute`**: * * How the service worker handles a request. Kept free of DOM and worker * globals so the app's tests can cover it. * * - `share`: a POST from the operating system's share sheet (the manifest's * share_target), stored for the app to pick up. * - `navigate`: a page load. Network first so every page keeps the security * headers it was deployed with; the cached app shell only answers offline. * - `asset`: a hashed build file or a precached public file. Cache first; * hashed names never change content. * - `network`: everything else, untouched. API, auth, media and live * connections are never cached: they carry private data.

### `apps/web/src/lib/wasm/argon2.ts`

- **`export { argon2id } from "hash-wasm";`**: Only Argon2id, so the dynamic import doesn't pull in every hash-wasm algorithm.

### `apps/web/src/lib/wasm/digests.ts`

- **`export { createCRC32, createMD5, createSHA256 } from "hash-wasm";`**: Only the digests uploads use, so the dynamic import doesn't pull in every hash-wasm algorithm.

### `apps/web/src/prerender.tsx`

- **`import`**: * * Build-time HTML for the public doc pages (build/seo.ts loads this in * Node). A small router holds just these pages, so their links resolve * without loading the app.

### `apps/web/sw/sw.ts`

- **`import { routeRequest } from "../src/lib/sw-routing.ts";`**: * * Phemera's service worker: makes the app installable, keeps the app shell * available offline, and receives files and text from the share sheet. * * Only build output and a few public files are cached. Pages always come from * the network when it's there (so their security headers stay current), and * API, auth and media requests are never touched. A new version waits until * the page asks it to take over, so an open transfer is never cut off.

### `alchemy.run.ts`

- **`htmlHandling: "auto-trailing-slash"`**: `/about` serves the pre-rendered about.html (apps/web/build/seo.ts); other paths fall back to the app.

### `apps/web/src/components/share-app.tsx`

- **`CreateLinkPanel`**: Panels load on their own, after the share page; they're fetched as soon as the browser is idle, so opening one rarely waits.

### `apps/web/src/main.tsx`

- **`releaseStaticHead`**: * * The build writes search and share tags into the HTML for crawlers * (build/seo.ts). The router manages the head from here on, so the static * copies go first, or pages would end up with two titles.
- **`await router.load();`**: A pre-rendered doc page stays on screen until its route is ready, then React replaces it in the same task, so nothing flashes in between.

### `apps/web/src/routes/__root.tsx`

- **`head: () => routeHead(privateHead())`**: Pages without their own head keep the site name and stay out of search.

### `apps/web/src/routes/_app/dashboard.tsx`

- **`Route`**: The dashboard opens as a panel over the share page; keep old links working.

### `apps/web/src/routes/_app/links.tsx`

- **`Route`**: The links page became the dashboard panel; keep old bookmarks working.

### `apps/web/src/routes/s.$code.tsx`

- **`component: lazyRouteComponent`**: Passed directly (not wrapped) so the router awaits `.preload()` before rendering; `Lazy` then never suspends via `use()`, which React 19.3 rejects when the resolved render skips it.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
