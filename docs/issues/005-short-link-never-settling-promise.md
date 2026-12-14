# Replace the never-settling promise in the short link route

**Labels:** tech-debt, frontend, routing

## Where

`apps/web/src/routes/s.$code.tsx`: `leavingPage` (now `Promise.withResolvers<never>().promise`) is awaited after `globalThis.location.assign(...)`, so the route stays pending and keeps showing "Opening link" while the browser leaves.

## Problem

A promise that never settles keeps the loader alive for as long as the tab stays open, and it depends on the navigation actually happening. If it doesn't (blocked, cancelled, or `about:blank`), the page hangs on "Opening link" forever.

## Suggested fix

Throw a `redirect({ href, reloadDocument: true })` from the loader. If that can't keep the pending UI up, give the route a dedicated "leaving" state with a timeout fallback that offers a manual link.

## Done when

No promise in the route is left unsettled on purpose.
