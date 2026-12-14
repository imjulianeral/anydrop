# Share backend constants with the clients instead of copying them

**Labels:** tech-debt, billing, consistency

## Where

| Constant | Copies |
| --- | --- |
| Plan-granting subscription statuses | `apps/backend/lib/phemera/billing.ex` (`@granting`), `apps/backend/lib/phemera/backoffice.ex` (`@granting`), `apps/web/src/components/account/plan-panel.tsx` (`GRANTING`), `apps/backoffice/src/lib/accounts.ts` (`LIVE`) |
| Plan prices (US cents) | `apps/backend/lib/phemera/plans.ex` (`@prices`), `infra/billing.ts` (`offers`) |
| Password length limits | `Phemera.Auth.Identity`, `apps/web/src/components/account/email-forms.tsx` (`MIN_PASSWORD_LENGTH`) |
| Files per zip bundle | `apps/backend/lib/phemera/moderation/signals.ex` (`@max_members`), `apps/web/src/lib/zip.ts` (`maxBundleFiles`) |
| Largest file (R2 limit) | `apps/backend/lib/phemera/sharing/transfer.ex` (`@max_file_bytes`), `apps/web/src/lib/config.ts` (`maxFileBytes`) |

## Problem

Each value is written out by hand in two to four places. Comments like "as in the backend's Phemera.Billing" and "change both together" were the only thing keeping the copies in step. Those comments are gone now, so nothing does.

## Suggested fix

`apps/web/src/lib/plan-catalog.json` already shows the pattern: `Phemera.Plans.catalog/0` is written to JSON, and `plans_test.exs` fails when the two drift. Do the same here:

1. Add the statuses, password limits, bundle size and file limit to the published catalog (or a sibling `limits.json`), and have the web app and backoffice import it.
2. Have `infra/billing.ts` read prices from the same JSON rather than its own `offers` table.
3. In the backend, `backoffice.ex` should call `Phemera.Billing` for the granting statuses instead of redefining them.

## Done when

Each value is defined once, and a test fails if a generated copy drifts.
