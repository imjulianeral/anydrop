# Installable app (PWA)

Phemera installs as an app on Android, desktop Chrome and Edge, and (through **Share → Add to Home Screen**) on iOS. Installed, it opens in its own window, starts offline, and appears in the system share sheet.

## Pieces

- **`public/manifest.webmanifest`**: name, icons (the 512 px icon doubles as the maskable icon) and the share target.
- **`sw/sw.ts`**: the service worker, built by `build/service-worker.ts` into `/sw.js` as a standalone script. The plugin gives it its own build, so the app's code splitting can't pull shared modules into chunks a worker can't load. It also injects the list of files to precache, plus a version hashed from their contents.
- **`src/lib/pwa.ts`**: registers the worker (production builds only), detects a waiting update, and holds the browser's install prompt.
- **`src/components/pwa.tsx`**: the **Update ready** island and the dock's **Install app** button. The button only shows when the browser offers installation.

## What the worker caches

| Request | Handling |
| --- | --- |
| Page loads | Network first. Each page keeps the security headers it was deployed with. The cached app shell is used only when the network fails. |
| `/assets/*` and the shell's public files | Cache first. Hashed names never change content. |
| `/api`, `/auth`, `/media`, `/cable`, `/link-preview` and other origins | Never touched. Private data is never cached, and the link preview keeps its own frame headers. |

A new version installs in the background. The worker checks on every load, hourly, and when the app returns to the foreground. It then waits until the person taps **Reload** on the island, so an upload in progress is never cut off. After that, it deletes the old version's cache.

## Share target

Sharing files, text or a link to Phemera from another app POSTs to `/share-target`. The worker saves the share in Cache Storage (`phemera-share`) and opens the app. The app picks it up on load and deletes it, then asks for a device or group on the island. Picking one opens the file composer (for files) or a message prefilled with the text. The share stays on the device until it's sent, and is encrypted like any other drop. Shares are dropped if nobody picks them up within an hour.

## Checking it

`nub run build && nubx vite preview`, then open Chrome DevTools → **Application** for the manifest, service worker and caches. `localhost` counts as secure, so installing and the share target work there too. `_headers` sends `Cache-Control: no-cache` for `/sw.js` and the manifest so updates aren't held back by the HTTP cache. `vite preview` doesn't apply `_headers`; Cloudflare does.
