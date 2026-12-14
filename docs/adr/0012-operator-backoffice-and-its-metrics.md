# ADR 0012: Operator backoffice and its metrics

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

`apps/backoffice` is a read-only console for operators (see docs/backoffice.md). These records define its access model and how each metric is counted.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/backoffice/src/components/overview/charts.tsx`

- **`PlanRing`**: * * Accounts per plan. Each ring is drawn against the largest plan; the list * beneath gives the counts and leads to that plan's accounts.

### `apps/backoffice/src/lib/access.ts`

- **`getAccess`**: * * Asked once and shared by every route guard, until signing in or out (or a * refused request) makes it stale. A failed lookup isn't kept.
- **`asOperator`**: * * Runs a backoffice request from a route loader. When the server no longer * lets this browser in, the loader goes back to sign-in instead of failing.

### `apps/backoffice/src/lib/backoffice.ts`

- **`paid: number;`**: * Accounts on any plan but Free, enterprise contracts included.
- **`active: number;`**: * Accounts with a saved device seen in the range.
- **`sign_in: { google: number; github: number; email: number; passkey: nu…`**: * Accounts that can sign in each way; one account can count in several.
- **`collecting: boolean;`**: * False where plans are granted without Creem, so nothing is collected.
- **`mrr_cents: number;`**: * Live subscriptions at list price; a yearly plan counts a twelfth.

### `apps/backoffice/src/lib/overview.ts`

- **`Bucket`**: * What one bar covers: a range's days outgrow bars after about a month.
- **`atNoon`**: * Noon UTC, so the day never shifts in a viewer's time zone.
- **`monthLabel`**: The year tells apart the two Octobers at the ends of a 12-month range.
- **`growthPoints`**: * * Accounts at the end of each day, counted back from today's total. Deleted * accounts leave no trace, so this is the growth of the accounts that exist.

### `apps/backoffice/src/routes/_app.tsx`

- **`Route`**: * * Everything behind sign-in. The guard is for navigation only: the backend * checks every request itself and answers operators alone.

### `apps/backoffice/src/routes/_app/accounts.tsx`

- **`AccountsSearch`**: * The address carries only what differs from the unfiltered first page.

### `apps/backoffice/src/routes/_app/index.tsx`

- **`toSearch`**: * The address carries a range only when it isn't the usual one.

### `apps/backend/lib/phemera/backoffice.ex`

- **`@billed ~w(active past_due scheduled_cancel)`**: Statuses Creem bills each period. A trial hasn't paid yet, and a scheduled cancellation still pays for the period it's in.
- **`active_accounts`**: Accounts with a saved device that was seen since `since`. A device keeps only its latest visit, so there is no earlier period to compare with.
- **`arr_cents: round(monthly * 12)`**: From the unrounded month, so twelve yearly twelfths make a whole year.
- **`monthly_amount`**: What a month of these subscriptions bills at list price, in cents. A yearly plan's twelfth isn't whole, so this is a float until it's shown.

### `apps/backend/priv/repo/migrations/20261011000000_create_backoffice.exs`

- **`alter table(:users) do`**: Who may open the backoffice. Nothing in the app grants it: operators are named from a release shell (Phemera.Release.set_operator/2).

### `apps/backend/config/runtime.exs`

- **`backoffice_origin =`**: The backoffice signs operators in on its own origin (docs/backoffice.md). Standalone dev and tests assume its Vite server; production has none unless BACKOFFICE_ORIGIN names it.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
