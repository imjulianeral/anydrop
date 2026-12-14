# Restore code splitting for /s/$code once workerd serves encoded `$` paths

**Labels:** tech-debt, performance, upstream

## Where

`apps/web/vite.config.ts`: `splitBehavior` excludes `s.$code.tsx`.

## Problem

Splitting that route emits `s.$code.tsx?tsr-split=*`. workerd serves the percent-encoded `$` path as HTML instead of as the module, so the route is bundled unsplit. The short link page is the most visited public page, so it gains the most from splitting.

## Suggested fix

Reproduce this against current workerd/wrangler and report it upstream if it isn't already reported. Alternatively, rename the file so the route ID has no `$`, using TanStack's `{-$param}` or a virtual route config.

## Done when

`splitBehavior` has no exception for this route.
