# ADR 0008: Team custom domains

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Teams can serve their link pages from their own hostnames through Cloudflare for SaaS. These records cover routing, verification and local-mode behaviour.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/components/custom-domain-settings.tsx`

- **`CustomDomainSettings`**: * * The team's own hostnames for its links, under the link page design. The * owner connects, removes and picks the primary one that new links use, up * to what the plan covers; members see which ones their links use.

### `apps/web/src/lib/custom-domain.ts`

- **`CustomDomainStatus`**: * * `pending` until the CNAME verifies and the certificate is issued; `failed` * when Cloudflare gave up on the hostname, so it needs reconnecting.
- **`txt: { name: string; value: string } | null;`**: * Only needed when the CNAME sits behind another proxy.

### `infra/customDomains.ts`

- **`customDomainTarget`**: * * Teams point `CNAME links.acme.com → cname.phemera.link`. Cloudflare for SaaS * then serves their hostname from this zone: its certificate, and the Worker * routes in `alchemy.run.ts` and `infra/Api.ts`.
- **`CustomDomainOrigin`**: * * The zone's fallback origin. Setting one turns Cloudflare for SaaS on. The * record only has to exist and be proxied: Worker routes answer every request, * so `100::` (the discard prefix) never receives traffic.
- **`CustomHostnamesToken`**: * * Lets the backend create, check and delete custom hostnames. Container init * can't call the Cloudflare API to look up the zone ID, so the token covers the * account's zones and the backend finds the website's zone by name (Zone Read).

### `apps/web/src/lib/config.ts`

- **`websiteOrigin`**: * The main site's origin; teams' custom domains serve only link pages.

### `apps/web/src/lib/short-link.ts`

- **`teamDomainRedirect`**: * * Where to send a visitor whose link lives on a team's custom domain, with * this page's query and #key carried over. Only link pages are followed.
- **`mainSiteRedirect`**: * * A team's custom domain serves only link pages: anything else there belongs * on the main site. Null when this page may render here.

### `apps/web/src/main.tsx`

- **`elsewhere`**: On a team's custom domain only link pages render.
- **`if (!isCustomHost())`**: The app installs from the main site, never from a team's domain.

### `apps/web/src/routes/s.$code.tsx`

- **`target`**: The link lives on its team's domain: go there, keeping the query and the #key, and stay on "Opening link" while the page changes.

### `apps/backend/lib/phemera/custom_domains.ex`

- **`@pending_days 7`**: A domain that never verified is removed after this long, unless links use it.
- **`{:error, changeset} ->`**: Another request won the race; don't leave a billed hostname behind.
- **`local_dev_host?`**: `links.localhost` reaches the dev server, so local mode accepts it.

### `apps/backend/priv/repo/migrations/20261005000000_create_custom_domains.exs`

- **`alter table(:short_links) do`**: Links keep their domain for life; removing the domain moves them back to phemera.link.

### `apps/backend/config/runtime.exs`

- **`cloudflare:`**: Cloudflare for SaaS custom hostnames. Without a token and zone (and always in tests), team domains run in local mode and are active as soon as they're connected.

### `apps/backend/lib/phemera/sharing.ex`

- **`custom_domain_id`**: Links from a team with an active domain open there for life.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
