# Remove the cast in `routeHead` for JSON-LD meta tags

**Labels:** tech-debt, types, upstream

## Where

`apps/web/src/lib/seo.ts`: `routeHead` casts the tags because TanStack Router renders `script:ld+json` meta entries but its meta type leaves them out.

## Problem

The cast hides every type error in the head tags, not only the missing `script:ld+json` key.

## Suggested fix

Check whether the current `@tanstack/react-router` types include `script:ld+json`. If they don't, narrow the cast to one typed helper that builds that entry, or move the JSON-LD into `scripts`. Report the gap upstream.

## Done when

`routeHead` type-checks without `as`.
