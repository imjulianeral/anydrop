# ADR 0009: Plans, feature gates and the shared catalog

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

`Phemera.Plans` is the source of truth for plans, prices and the features each one unlocks. The web app reads a JSON copy of the catalog.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/lib/plan-gates.ts`

- **`import catalog from "./plan-catalog.json" with { type: "json" };`**: `Phemera.Plans.catalog/0` written out; the backend enforces the same map.
- **`planAllows`**: * * Whether to show a feature as available. True while the plan is still * loading (`undefined`), so nothing flashes locked for someone who has it.

### `apps/web/src/lib/plans.ts`

- **`import catalog from "./plan-catalog.json" with { type: "json" };`**: Written from `Phemera.Plans.catalog/0`; the backend's plans test fails when the two drift, so the public pricing page can be pre-rendered from it.
- **`takePlanChoiceFromUrl`**: * * Reads the `?plan=` choice off the address and remembers it for this tab, * so it survives signing in (even through a Google or GitHub redirect).

### `apps/web/src/components/share-app.tsx`

- **`history: null`**: Links already made stay reachable on any plan, to copy or delete.
- **`circles`**: The circles the plan shows: no groups without them in the plan, and the viewer's own devices count as nearby ones without saved devices.

### `apps/web/src/lib/circle-filter.ts`

- **`entitledCircles`**: * * The circles a plan lets the page show. Without groups in the plan there are * none to pick. Without saved devices, the viewer's own devices are just * devices nearby, so they stay reachable on the same network.

### `apps/backend/lib/phemera/plans.ex`

- **`@features %`**: The smallest plan that includes each feature beyond sharing with a nearby device; larger plans include it too. The web app reads these from the catalog, so its locks and the pricing page follow this map.
- **`@free_daily_bytes 10 * @gb`**: Free uploads have no storage quota; this caps what one network can send a day.

### `apps/backend/priv/repo/migrations/20261006000000_create_billing.exs`

- **`create table(:free_upload_days, primary_key: false) do`**: Bytes the free plan uploaded per network per day. Only a hash of the address is kept.

### `apps/backend/test/phemera/plans_test.exs`

- **`published =`**: The web app pre-renders /pricing from this file. Rewrite it with `mix run --no-start -e 'IO.puts(Jason.encode!(Phemera.Plans.catalog(), pretty: true))'`.

### `apps/backend/lib/phemera/accounts.ex`

- **`reachable_user_ids`**: Reaching saved devices from another network is part of a plan; without one they are only seen like any other device, while they're nearby.
- **`relation`**: Only while the plan reaches saved devices; otherwise the owner's other devices are just devices nearby.

### `apps/backend/lib/phemera/device_ownership.ex`

- **`plan`**: Saving a device takes a plan with saved devices. Listing, renaming and removing stay open, so an account that lost the plan can still tidy up.

### `apps/backend/lib/phemera/groups.ex`

- **`plan`**: Making and changing groups takes a plan with groups. Members of someone else's group, and owners who lost the plan, can still send, leave or delete.

### `apps/backend/lib/phemera/sharing.ex`

- **`link_feature`**: Sending to a group takes a plan with groups. A transfer to nobody in particular is the content of a link.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
