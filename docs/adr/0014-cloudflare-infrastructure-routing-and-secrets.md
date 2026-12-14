# ADR 0014: Cloudflare infrastructure, routing and secrets

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

The stack is deployed with Alchemy onto Cloudflare (Workers, containers, R2, Email Sending, Cloudflare for SaaS). Routing, secrets and provider behaviour are configured in `alchemy.run.ts` and `infra/`.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `infra/billing.ts`

- **`BillingSecret`**: * * Shared by the Api Worker and the backend to authorize billing syncs. Set it * once in `.env` (e.g. `openssl rand -hex 32`).
- **`CreemApiKey`**: * * The store's API key, which Alchemy's Creem provider deploys with * (infra/creem). The backend uses it too, to start checkouts and manage * subscriptions. A `creem_test_…` key works against Creem's test mode.

### `infra/creem/Api.ts`

- **`archiveProduct`**: * Creem never deletes products: archiving keeps them for past orders.

### `infra/creem/AuthProvider.ts`

- **`apiUrlForKey`**: * * Creem's test and live modes are separate APIs whose keys don't work on * each other. Test keys start with `creem_test_`, so the key alone picks the * API unless `CREEM_API_URL` says otherwise.
- **`CreemAuth`**: * * Registers Creem with Alchemy's profiles, so `alchemy profile edit --add * Creem` stores a key, and CI reads `CREEM_API_KEY` instead.

### `infra/creem/ConsumeEvents.ts`

- **`consumeEvents`**: * * Subscribes the host (such as a Cloudflare Worker) to Creem webhook events. * On deploy this creates the {@link Webhook} endpoint at the host's URL and * binds its signing secret to the host; at runtime it claims `path`, * verifies `creem-signature` and runs `process` once per event. A handler * that dies answers 500, so Creem retries the delivery. * * Provide {@link ConsumeEventsLive} on the host's Effect. * * @example * `typescript * yield* consumeEvents( * { events: [SubscriptionPaid, SubscriptionCanceled] }, * (event) => Effect.log(event.type, event.object.id) * ); * `
- **`handleDelivery`**: * * Answers one delivery: 405 for anything but POST, 500 while the secret is * missing (so Creem retries once it is bound), 401 for a bad signature, 400 * for a payload that doesn't decode, and 200 once the handler has run or * when no handler wants the event.
- **`context`**: Creem only delivers to public URLs; under `alchemy dev` the host is local.
- **`yield* host.bind(`creem-webhook:${path}`,`**: A binding rather than a prop: the endpoint depends on the host's URL.

### `infra/creem/Credentials.ts`

- **`CreemCredentials`**: * * The key and API the Creem providers call with. The service is an Effect so * nothing resolves until an operation runs: provider layers are built on * every CLI invocation, before any profile is configured.

### `infra/creem/Events.ts`

- **`MetadataSchema`**: * * Creem webhook events (https://docs.creem.io/code/webhooks). Each export * is what `consumeEvents` subscribes to, and names the shape the handler * receives. The schemas decode the fields integrations act on; Creem sends * more, and the handler never sees the rest.

### `infra/creem/Ownership.ts`

- **`ownerKeys`**: * * How Creem objects record which stack owns them. Products carry metadata, * so the owner goes there under `alchemy_*` keys. Webhook endpoints have * only a name, so the owner is the name itself.

### `infra/creem/Product.ts`

- **`taxCategory?: TaxCategory;`**: * Changing it replaces the product: Creem can't update it in place.
- **`Product`**: * * A Creem product: one price on one billing period. Name, description, * price, currency, period, tax mode, success URL and metadata update in * place (a new price becomes the product's default price; existing * subscribers keep theirs). Destroying it archives it, since Creem keeps * products for past orders. * * @example * `typescript * const pro = yield* Product("ProMonthly", { * name: "Pro", * description: "Everything in Free, and more.", * price: 400, * currency: "USD", * billingPeriod: "every-month", * }); * `

### `infra/creem/Signature.ts`

- **`sign`**: * * Creem's `creem-signature` header: HMAC-SHA256 of the raw request body, * keyed with the endpoint's signing secret, as lowercase hex.

### `infra/creem/Webhook.ts`

- **`Webhook`**: * * A Creem webhook endpoint. URL, events and status update in place, and the * signing secret survives updates. `consumeEvents` creates one for its host, * so declare this directly only for a URL Alchemy doesn't host.

### `infra/email.ts`

- **`mailDomain`**: * * Subdomain registered with Cloudflare Email Sending. Cloudflare provisions * its DKIM, SPF and return-path records in the zone.
- **`MailSecret`**: * * Shared by the Api Worker and the backend to authorize `/internal/mail`. * Set it once in `.env` (e.g. `openssl rand -hex 32`); deploys bind it as a * Worker secret and pass it to the backend container.
- **`PrivacyMail`**: * * Forwards privacy@ to a person's inbox with Cloudflare Email Routing, which * adds the zone's MX records. Set PRIVACY_INBOX in `.env`; Cloudflare emails * that address a verification link on the first deploy, and mail only flows * once it's clicked.

### `alchemy.run.ts`

- **`"AnyShare"`**: Still named for AnyShare: renaming the stack would recreate every Cloudflare resource. The workers.dev URLs stay allowed by CORS next to the custom domain.
- **`creemProviders()`**: Billing (infra/billing.ts) through our own Creem provider (infra/creem). Deploys need CREEM_API_KEY; `alchemy dev` declares no Creem resources, so it doesn't.
- **`yield* Cloudflare.Email.SendingSubdomain("MailDomain",`**: Cloudflare Email Sending for mail.phemera.link: DKIM, SPF and the return path land in the zone. `alchemy dev` sends to the local simulator instead, so it needs none of this.
- **`routes: [{ pattern: "*/*", zoneName: websiteDomain }]`**: Teams' own hostnames reach this zone through Cloudflare for SaaS; the catch-all route serves them link pages. More specific routes in infra/Api.ts keep the API host and `/media/*` on the Api Worker.
- **`backoffice`**: The operators' backoffice (docs/backoffice.md). It calls `/auth/*` on its own origin, which infra/Api.ts routes to the Api Worker, so it has no use for a workers.dev address.
- **`routes: [{ pattern: `${backofficeDomain}/\*`, zoneName: websiteDomain }]`**: More specific than the website's `*/*`, which would otherwise take this hostname.

### `infra/Api.ts`

- **`routes: [`**: Serves auth on the website's origin so the session cookie stays first-party, and link page images so the site's CSP allows them, on teams' custom domains (`*/media/*`) too. Zone routes run ahead of custom domains and the most specific pattern wins, so the API host needs its own route or the website's `*/*` would take it. The backoffice serves auth on its own origin the same way, with its own session cookie.
- **`if (!(yield* ALCHEMY_DEV))`**: Creem webhooks at /webhooks/creem, verified here and synced by the backend. Dev runs billing in local mode, without Creem.
- **`if (isMediaPath(request.url))`**: Link page images come straight from the bucket, never the backend.
- **`Effect.orElseSucceed(() =>`**: JSON in the `{ error }` shape the web app shows, so a restart reads as an outage instead of a failed action.

### `infra/Backend.ts`

- **`start`**: Binding never starts the container. `start` is a no-op once it runs.

### `infra/ElixirBackend.ts`

- **`authOrigin`**: Passkeys, Google and GitHub sign-in and the mail HELO name all derive from this.
- **`customHostnames`**: Team domains. Dev leaves these empty, so the backend runs them in local mode, where a domain is active as soon as it's connected.
- **`creem`**: Billing. Dev leaves these empty, so checkout grants plans locally.
- **`ALCHEMY_DEV: String(dev)`**: `alchemy dev` sets the Effect config, not process.env.

### `infra/cors.ts`

- **`publicLinkPath`**: Opening a short link sends no credentials, and link pages may be served from any team's custom domain, so these answer every origin.

### `infra/media.ts`

- **`MEDIA_PATH`**: Link page images only: the same bucket holds private transfers, which this route must never reach. Mirrors `Phemera.LinkDesigns.media_key?/1`.
- **`IMAGE_HEADERS`**: Each upload gets a new key, so a URL always shows the same bytes.

### `apps/backend/lib/phemera/mailer/cloudflare_adapter.ex`

- **`tls_options`**: The request carries the mail secret, so verify who answers it.

### `apps/backend/config/config.exs`

- **`config :swoosh, :api_client, false`**: Production mail goes through Cloudflare Email Sending via the Api Worker (`Phemera.Mailer.CloudflareAdapter`); Swoosh needs no HTTP API client.

### `apps/backend/lib/phemera/link_designs.ex`

- **`@key Regex.compile!("^link-designs/#{@uuid}/(logo|background_image)/#…`**: The only object keys the media route serves: never a transfer.
- **`image_url`**: Keys are unique per upload, so a URL never changes what it shows.

### `apps/backend/lib/phemera_web/router.ex`

- **`get "/media/*path", PhemeraWeb.LinkDesignMediaController, :show`**: Link page images. The Api Worker answers these from the files bucket; this route only serves a backend running on its own.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
