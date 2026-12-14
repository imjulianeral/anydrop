# Remove the Alchemy env-var workarounds for the backend container

**Labels:** tech-debt, infra

## Where

- `infra/ElixirBackend.ts`: `optionalSecret` turns unset keys into `""`, and `AUTH_ORIGIN` and `BACKOFFICE_ORIGIN` are wrapped in `encodeURIComponent` so they survive Alchemy's dev loopback rewrite.
- `apps/backend/config/runtime.exs`: `env_present` treats `""` as missing and decodes the URL-encoded origins.

## Problem

Both sides carry code to undo how Alchemy passes environment variables to the container in dev. Any new origin-like variable needs the same encode/decode pair, and forgetting it fails only under `alchemy dev`.

## Suggested fix

Check whether the current `alchemy`/`@alchemy.run/docker` beta can pass optional values as absent and can skip the loopback rewrite for a given variable. If it can, delete both halves. If it can't, report it upstream and link the report here.

## Done when

`runtime.exs` reads plain `System.get_env/1` values for these settings.
