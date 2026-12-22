# ADR 0010: Billing with Creem

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Paid plans are sold through Creem as merchant of record. The Api Worker verifies webhooks and hands subscription IDs to the backend, which reads the rest from Creem and applies it to `users.plan`.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/backoffice/src/lib/accounts.ts`

- **`planNote`**: * * The line under an account's plan: how it pays, and the team it belongs to. * A member works under the owner's plan, so their own usually reads Free.

### `apps/backoffice/src/lib/backoffice.ts`

- **`user_id: string | null;`**: * Null once the account was deleted; the payment stays on record.

### `apps/web/src/components/account/plan-panel.tsx`

- **`ACTIVATION_POLL_MS`**: * Creem's webhook can land a moment after checkout sends people back.
- **`if (url)`**: The first extra domains are bought through checkout.
- **`cancellableSubscription`**: * * The subscription the account can cancel: its own paid plan, live and not * already ending. Teammates and enterprise accounts have none.
- **`CancelPlan`**: * * Cancels at the end of the paid period, after asking once: the plan and * any extra domains stay until then, and nothing more is charged.

### `apps/web/src/lib/billing.ts`

- **`status: string;`**: * * Creem's status; `past_due` keeps the plan while the card is retried, and * `scheduled_cancel` until the paid period ends.
- **`cancelPlan`**: * * Cancels at the end of the period already paid for; the plan stays until * then. (Creem's own portal cancels at once instead.)
- **`setExtraDomains`**: * * Extra domains are their own Creem subscription: buying the first ones * returns a checkout `url` to follow; later changes apply in place.

### `infra/billing.ts`

- **`BILLING_SYNC_PATH`**: * * Where the Api Worker hands verified Creem events to the backend. The * Worker refuses it from the outside, so only its own calls get there.
- **`offers`**: Limits from the Phemera Competitor Tiers doc. Prices rose on 2026-12-22 with Cloudflare’s R2 storage rate, so every plan stays positive with its quota full; `docs/billing.md` has the figures.
- **`description:`**: Sold per unit: the subscription's units are the number of domains.
- **`CreemCatalog`**: * * One Creem product per plan and billing period: a Creem product carries a * single price. Each product's `plan_key` metadata is `<plan>_<interval>`, * which is how the backend tells plans apart in the subscriptions Creem * sends back. Creem is the merchant of record, so tax is added on top by * the buyer's country.
- **`forwardCreemEvents`**: * * Subscribes the Api Worker to Creem's checkout and subscription events. * `consumeEvents` creates the webhook endpoint and verifies each delivery; * this passes the subscription ID (and a paid one's transaction) on to the * backend, which reads the rest from Creem. A failed hand-off fails the * delivery, so Creem retries it. Paid transactions are what the backoffice * counts as revenue.

### `apps/web/src/lib/auth.ts`

- **`plan: PlanId;`**: * * The account's own plan. Team and Multi Team (and enterprise contracts) * create a team and invite people by email; members use the owner's plan.

### `apps/backend/lib/phemera/billing.ex`

- **`@granting ~w(active trialing past_due scheduled_cancel)`**: Statuses that keep the plan. past_due keeps it while Creem retries the card, and scheduled_cancel until the period it was paid for ends.
- **`follow_plan`**: The extra-domain subscription follows the plan: it ends with Multi Team and moves to the plan's billing interval.
- **`check_buyer`**: Teammates work under the owner's plan, and operators manage enterprise.
- **`end_extra_domains`**: However the plan ended (Creem's portal, failed payments, the period running out), its extra domains end with it instead of billing on. A failure fails the sync, so Creem retries the event.
- **`unless user.plan == "enterprise" do`**: Operators set enterprise by hand; Creem never takes it away.
- **`product_kind`**: The product's key (`team_year`): from the configured product IDs, or the `plan_key` metadata infra/billing.ts puts on each product.

### `apps/backend/lib/phemera/billing/creem.ex`

- **`@update_behavior "proration-charge-immediately"`**: Upgrades and unit changes charge or refund the difference straight away.

### `apps/backend/lib/phemera/plans.ex`

- **`"enterprise" => %`**: Custom contracts: no storage quota and files up to R2's object limit.

### `apps/backend/lib/phemera_web/controllers/internal/billing_controller.ex`

- **`{:error, reason} ->`**: A failure makes the Worker fail the delivery, so Creem retries.

### `apps/backend/priv/repo/migrations/20261011000000_create_backoffice.exs`

- **`create table(:billing_invoices, primary_key: false) do`**: Only the amount and the day are kept, and they outlive the account: the money was received either way.

### `apps/backend/priv/repo/migrations/20261123000000_switch_billing_to_creem.exs`

- **`change`**: Billing moved from Stripe to Creem before it took a payment, so the IDs change name and no rows need converting.
- **`alter table(:billing_subscriptions) do`**: A Creem subscription holds one product, so a Multi Team plan's extra domains are their own subscription.

### `apps/backend/config/runtime.exs`

- **`creem:`**: Creem billing. Without an API key (and always in tests) checkout grants plans locally. CREEM_PRODUCTS is JSON from infra/billing.ts, such as {"pro_month": "prod_..."}. CREEM_API_URL picks the test or live API; a `creem_test_` key implies the test API when it's empty. Production outside `ALCHEMY_DEV` refuses to boot without `CREEM_API_KEY`, so a lost secret can't turn on local mode and grant plans for free.

### `apps/backend/lib/phemera/auth.ex`

- **`with :ok <- Phemera.Billing.cancel_for_deletion(user)`**: Stop billing first; the account's subscription row goes with it, and with it the IDs needed to stop the charges.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
