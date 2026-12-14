# Give `useIslandActivity` a real dependency list

**Labels:** tech-debt, frontend, performance

## Where

`apps/web/src/components/island-host.tsx`: `useIslandActivity` runs a `useLayoutEffect` with no dependency array, because the activity object carries new React elements on every render.

## Problem

The effect republishes to the island store after every render of every caller, and the island host re-renders each time. The missing deps are deliberate, so the lint rule can't tell this case from a mistake.

## Suggested fix

Publish a stable descriptor (id, priority, and a render function or memoized element) and key the effect on the id and priority. Alternatively, move the island to `useSyncExternalStore` so callers set their activity during render.

## Done when

The effect has an exhaustive dependency list.
