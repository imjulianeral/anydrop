# Billing

Paid plans run on [Creem](https://www.creem.io), our merchant of record: Creem sells the subscription, adds and remits sales tax and VAT, and hosts checkout and the customer portal. Limits follow the Phemera Competitor Tiers doc. Prices started there too, and rose on 2026-12-22 to cover Cloudflare’s new R2 storage rate (see [What storage costs](#what-storage-costs)).

| Plan | Monthly | Yearly | Storage | Max file | Kept up to | Seats | Custom domains |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Free | $0 | — | — | 2 GB | 24 hours | 1 | — |
| Pro | $5 | $50 | 100 GB | 10 GB | 7 days | 1 | — |
| Team | $30 | $300 | 1 TB | 100 GB | 7 days | 10 | 1 |
| Multi Team | $65 | $650 | 2.5 TB | 500 GB | 7 days | 25 | 10, then $1 each |

Features by plan, decided on 2026-10-10. Sharing with devices on the same network needs no plan and no account.

| Feature                                     | Smallest plan |
| ------------------------------------------- | ------------- |
| Saved devices, from any network             | Pro           |
| Short links to URLs, files and messages     | Pro           |
| Link page customization (design and domain) | Team          |
| Groups of devices                           | Team          |
| Dashboard and link activity                 | Team          |
| MCP server for AI assistants                | Team          |
| Teams                                       | Team          |

`Phemera.Plans` holds this map (`@features`) and publishes it in the catalog, which the web app reads from `plan-catalog.json`, so the locks, the pricing page and the API follow one source.

- **On the share page:** a viewer whose plan lacks groups sees none, and one whose plan lacks saved devices sees their own devices only as nearby ones. Picking **Groups** or **Devices** from the menu at the top then shows the paid plans in the middle of the page, with the smallest one that includes the feature lit.
- **In the app:** a panel the viewer's plan doesn't include shows a note naming the plan instead, with a button to choose it. This applies to signed-out visitors and to signed-in accounts alike, by the plan in effect (a team member's is the owner's). It covers the dock, links such as `/?panel=dashboard`, saving a nearby device and starting a group.
- **In the API:** the backend refuses the same things with `402` and `code: "plan_required"`, plus the `feature` and the `plan` to choose: creating a link (a short URL, or a file or message sent to no one in particular), saving a device, making or changing a group, sending to a group, and loading the dashboard. The MCP server itself answers `403` to a device whose plan doesn't include it (see [mcp.md](mcp.md)). Link pages, custom domains and teams were already refused below Team. The MCP tools go through the same checks.
- **What a lock never traps:** for a signed-in account, the note carries a way through to what already exists ("Links you already made", "Groups you’re already in", "Devices you already saved"), to delete, leave or remove it; adding more is refused. Signed out, the features are closed outright and nothing shows through.
- **Tests:** the rules are open in tests by default (`config :phemera, plan_features: :open`) so they can use a bare device. `Phemera.PlanFixture.enforce/0` switches them on for one test; `test/phemera_web/plan_features_test.exs` covers each feature.

Free uploads have no storage quota. Instead, each network can upload 10 GB a day; only a hash of its address is stored. `enterprise` is set by hand for custom contracts (`Phemera.Release.set_plan/2`). It has no storage quota and no file cap below R2's.

## What storage costs

Each paid plan has to stay positive with its quota full all month, on yearly billing too. Cloudflare is [raising R2 Standard storage](https://developers.cloudflare.com/changelog/post/2026-12-08-r2-pricing-update/) from $0.015 to $0.0185 per GB-month: on 2027-01-01 for new subscriptions, and on 2027-03-15 for ones that started before then. Its operation rates don't change.

| Plan | R2 when full, before | R2 when full, after | Left over, monthly billing | Left over, yearly billing |
| --- | --- | --- | --- | --- |
| Pro | $1.50 | $1.85 | $2.56 | $2.12 |
| Team | $15.00 | $18.50 | $9.83 | $5.39 |
| Multi Team | $37.50 | $46.25 | $14.81 | $4.77 |

"Left over" is per month, after R2 at the new rate, $0.10 for each included custom domain and Creem's 3.9% + $0.40 per payment. At the old $50, a full Multi Team plan billed yearly would have lost $7.24 a month. Extra domains use no storage, so they stay at $1.

## Where things live

- **Limits:** `Phemera.Plans` holds the limits and checks every new transfer. Team members work under the owner's plan and share its storage. Storage counts live files, including uploads in progress, so it frees up as transfers expire.
- **Legal pages:** the terms and privacy notice (`apps/web/src/components/docs`, English and Spanish) describe Creem as merchant of record from the facts in `MERCHANT_OF_RECORD` (`apps/web/src/lib/legal.ts`). What they say about cancelling, plan changes and refunds must match `Phemera.Billing`.
- **Prices:** `infra/billing.ts` creates one Creem product per plan and billing period with Alchemy, through our own Creem provider in `infra/creem` (see below). Prices are in US dollars and tax-exclusive. Each product's key is `<plan>_<interval>`, such as `team_year`: it is in the product's `plan_key` metadata, and the deploy passes the backend a `CREEM_PRODUCTS` map from key to product ID. The prices also appear in `Phemera.Plans`; change both together.
- **Pricing page:** `/pricing` compares every plan in one table and is pre-rendered for search, so it reads the catalog from `apps/web/src/lib/plan-catalog.json` rather than the API. That file is `Phemera.Plans.catalog/0` written out; the backend's plans test fails when the two differ. After changing a price or limit, rewrite it from `apps/backend` with `mix run --no-start -e 'IO.puts(Jason.encode!(Phemera.Plans.catalog(), pretty: true))' > ../web/src/lib/plan-catalog.json`. A paid plan's button there leads to `/?plan=<plan>&cadence=<month|year>`, which opens Plan & billing on that plan (after sign-in, for a guest).
- **Checkout and plan changes:** `Phemera.Billing` opens a Creem checkout for a first subscription, with the user's ID in its metadata. Later plan changes upgrade that subscription in place (prorated, charged straight away), after checking that the team's members and domains fit the new plan. Creem's customer portal covers payment methods and invoices.
- **Cancelling:** **Cancel plan** in Plan & billing (`POST /auth/billing/cancel`, `Billing.cancel/1`) schedules the plan's Creem subscription, and any extra-domain subscription, to end with the period already paid for, as the terms promise: the status becomes `scheduled_cancel`, nothing more is charged, and the plan stays until Creem reports it `canceled`. Creem's own portal also has a cancel button, but it ends the subscription at once; the terms say so. Without Creem (local mode) there's no paid period, so cancelling ends the plan straight away.
- **Extra domains:** a Creem subscription holds one product, so a Multi Team owner's extra domains are a second subscription to the `extra_domain_<interval>` product, one unit per domain. The first purchase goes through checkout; later changes set its units in place, and zero cancels it. It follows the plan: it moves to the plan's billing interval, and ends when the owner leaves Multi Team. It also ends when the plan does, however that happens (cancelled in Creem's portal, ended after failed payments, or a scheduled cancellation reaching the period's end): syncing an ended plan cancels the add-on at Creem, and if Creem refuses, the sync fails so the webhook is retried.
- **Webhooks:** the Api Worker receives Creem webhooks at `/webhooks/creem` through `consumeEvents` from `infra/creem`, which also creates the endpoint and verifies each `creem-signature`. The Worker passes only IDs to the backend's `/internal/billing/creem`, which refuses calls from outside: the subscription, who checked out (from `checkout.completed`), and the transaction a `subscription.paid` event paid. The backend then fetches the subscription from Creem, so events arriving out of order can't leave a stale plan. If the hand-off fails, the delivery fails and Creem retries it (five attempts over about six hours). Paid transactions are stored as the amount and day paid, which is what the [backoffice](backoffice.md) counts as revenue.
- **Losing a plan:** `active`, `trialing`, `past_due` and `scheduled_cancel` (until the period ends) keep the plan. Any other status moves the owner to Free. Their team keeps working for sharing, but link pages, invitations and custom domains stop. Domains past the new plan's allowance are deleted at Cloudflare, so they stop costing $0.10 a month each. Deleting an account first ends its subscriptions at Creem at once, without a refund, as the terms say. If Creem can't confirm that, the account is not deleted and the person is asked to try again, since a deleted account would leave nothing to stop the charges. Subscriptions Creem already ended, or no longer has, don't block it.

## Setup

Add to `.env` before deploying:

```sh
CREEM_API_KEY=creem_...              # Alchemy deploys with it; the backend uses it too
BILLING_SECRET=$(openssl rand -hex 32)  # Api Worker → backend sync
```

A `creem_test_...` key deploys to Creem's test mode (`https://test-api.creem.io`); set `CREEM_API_URL` to point a key elsewhere. The key needs the `webhooks:write` scope, since the deploy registers the webhook endpoint itself. Alchemy can also keep the key in a profile: `alchemy profile edit --add Creem`.

`alchemy dev` creates no Creem resources. The backend runs billing in local mode there, and in tests: checkout grants the plan straight away.

## The Creem provider

`infra/creem` is an Alchemy provider for Creem, built the way Alchemy's own providers are:

- `Creem.Product` (`Product.ts`) creates, updates and archives products. Name, description, price, currency, period, tax mode, success URL and metadata change in place; a new price becomes the product's default price, and existing subscribers keep theirs. A new tax category replaces the product, since Creem can't change it. Destroying a product archives it, because Creem keeps products for past orders.
- `Creem.Webhook` (`Webhook.ts`) manages a webhook endpoint and keeps its signing secret, which Creem only reveals on create or on request.
- `consumeEvents` (`ConsumeEvents.ts`) is a binding for any Alchemy webhook host, such as a Worker: it creates the endpoint at the host's URL, binds the secret, checks `creem-signature` (HMAC-SHA256 of the body) and decodes each event with Effect Schema.
- Ownership: products carry `alchemy_stack`, `alchemy_stage` and `alchemy_id` metadata, and webhook endpoints are named `alchemy/<stack>/<stage>/<id>`, so a lost state file finds them again instead of creating copies, and other stacks' objects read as unowned.

Its tests run with `nub run test` from the repository root. They call the real provider lifecycle (`reconcile`, `read`, `diff`, `delete`, `list`) through Alchemy's provider registry against an in-memory Creem API served by MSW (`creem-api.test-utils.ts`), which fails any request it doesn't handle. Webhook tests sign deliveries with Node's own HMAC, independently of the code under test. The backend's tests do the same for `Phemera.Billing` with a local Creem API (`test/support/creem_fixture.ex`).
