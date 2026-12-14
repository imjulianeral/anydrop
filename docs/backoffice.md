# Backoffice

The backoffice is the operators' view of Phemera: how many accounts there are, who pays, what was collected and how much the product is used. It lives at `https://backoffice.phemera.link` and is read-only. Nothing in it changes an account.

It is a second app, `apps/backoffice`, built with the same stack as the website (`apps/web`): Vite, React, TanStack Router, Tailwind and the same component and chart libraries, under the same Ultracite config.

## What it shows

- **Overview** (`/`), for the last 7, 30 or 90 days or 12 months:
  - accounts, new accounts, paid accounts and active accounts;
  - recurring revenue, revenue collected in the range, total revenue and live subscriptions;
  - accounts over time, accounts per plan, sign-ups, and the ways accounts can sign in;
  - recurring revenue per plan, with monthly, yearly, canceling and past-due counts;
  - product use: nearby sends, link views, links created, downloads, data sent and what moderation blocked;
  - what exists right now: devices, teams, custom domains, live links and stored bytes;
  - the latest sign-ups and payments.
- **Accounts** (`/accounts`): every account, newest first, with its plan, subscription, team, sign-in methods, devices and what it has paid. Search by name or email address, and filter by plan.

Three definitions are worth knowing:

- **Paid accounts** are accounts on any plan but Free, enterprise contracts included. A team member's own plan is Free; they work under the owner's.
- **Recurring revenue** is what live subscriptions bill at list price. A yearly plan counts a twelfth each month. Discounts and enterprise contracts, which are billed outside Creem, are not in it.
- **Revenue collected** is what Creem's paid transactions took in, tax included. Refunds are not subtracted.

Usage figures come from the daily counters (`Phemera.Usage`), which hold numbers only. The backoffice can't show what anyone shared.

## Who gets in

Only accounts marked as operators. Nothing in the app grants that; name an operator from a release shell:

```sh
bin/phemera eval 'Phemera.Release.set_operator("person@example.com")'
bin/phemera eval 'Phemera.Release.set_operator("person@example.com", false)'  # take it away
```

In local development, from `apps/backend`:

```sh
mix run -e 'IO.inspect(Phemera.Release.set_operator("person@example.com"))'
```

Several accounts can show the same email address (one per way of signing up), so an address that matches more than one is refused. The answer lists the matches; pass the account's ID instead.

Operators sign in on the backoffice itself, with a passkey or with their email and password. It is the same account as on phemera.link, but a separate session: the cookie belongs to `backoffice.phemera.link` alone. Google and GitHub sign-in work on the website only, so an account that signs in with either needs a passkey or a password first.

An account that isn't an operator is told so after signing in, and every backoffice request from it answers `403`.

## Where things live

- **App:** `apps/backoffice`. Routes are in `src/routes`; `_app.tsx` is the sign-in guard, which is for navigation only. The backend checks every request itself.
- **Endpoints:** `GET /auth/backoffice/operator`, `/auth/backoffice/overview?days=` and `/auth/backoffice/users?q=&plan=&page=`, in `PhemeraWeb.BackofficeController` behind `PhemeraWeb.Plugs.RequireOperator`. The queries are in `Phemera.Backoffice`.
- **Routing:** the backoffice calls `/auth/*` on its own origin. A zone route sends `backoffice.phemera.link/auth/*` to the Api Worker (`infra/Api.ts`), and the Vite dev server proxies it. The backend accepts that origin through `BACKOFFICE_ORIGIN` (`Phemera.Auth.origins/0`), for the session's origin check and for passkeys.
- **Revenue:** each `subscription.paid` event from Creem carries the transaction it paid, which reaches the backend with the subscription (see [billing.md](billing.md)) and is stored as a `Phemera.Billing.Invoice` row: the amount, the currency and the day. They stay when an account is deleted, without the account.
- **Headers:** `apps/backoffice/public/_headers` sets a content security policy that allows this origin only, and keeps the site out of search results.

## Local development

`nub run dev` serves the backoffice at http://localhost:3002, next to the website on port 3000. Both use the cookie for `localhost`, so signing in on one signs in on the other; in production they are separate.

For a standalone Vite server, run `nub run dev` in `apps/backoffice` with `VITE_API_URL` set to the Phoenix URL. The backend expects the backoffice at `http://localhost:3002` unless `BACKOFFICE_ORIGIN` says otherwise.

Billing runs without Creem in development, so no payments are recorded there: recurring revenue follows the plans you grant yourself, and revenue collected stays at zero.

## Verification

```sh
# apps/backend
mix test test/phemera_web/backoffice_controller_test.exs test/phemera/billing_test.exs

# apps/backoffice
nub run test
```
