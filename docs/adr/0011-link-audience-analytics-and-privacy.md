# ADR 0011: Link audience analytics and privacy

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Short links record coarse, privacy-preserving audience counts for their senders. These records define what is counted and what is never kept.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/lib/audience.ts`

- **`channelWords`**: Checked in order, so mail.google.com is email before google is search.
- **`hourGrid`**: * * Opens per weekday (Monday first) and hour in the viewer's time zone, from * the backend's UTC `"<ISO weekday>-<hour>"` values.

### `apps/web/src/lib/visit-params.ts`

- **`visitParams`**: * * Where a link page visitor came from, for the sender's audience numbers. * The page's API calls would otherwise always name this app as the referrer, * so the page forwards the site that linked to it (origin only) and any UTM * tags on its own URL. Nothing is sent when the visitor came from this app.

### `apps/web/src/components/dashboard/dashboard-panel.tsx`

- **`audienceNote`**: Audience breakdowns are totals for the loaded range, not per day.

### `apps/web/src/components/dashboard/use-dashboard.ts`

- **`REFRESH_MS`**: Live events only reach the device that owns a link, so account and team views refresh now and then to pick up the other devices.

### `apps/backend/lib/phemera/audience.ex`

- **`|> add_if(first_visit?(day, "owner:#{kind}:#{device_id}", visitor), f…`**: Account-wide uniques, counted per owning device and kind so the dashboard's type filter still applies.
- **`hour_of_week`**: ISO weekday and UTC hour, e.g. "2-14" for Tuesday 14:00. The dashboard shifts it into the viewer's time zone.

### `apps/backend/lib/phemera/audience/visit.ex`

- **`@bot ~r/bot\b|bot\/|bot-|crawl|spider|slurp|facebookexternalhit|faceb…`**: Crawlers, uptime checks, scripts and the fetchers that build link previews in chat apps. In-app browsers (Instagram, LinkedInApp, FBAV) are people.
- **`@aliases %`**: Hosts that are the same place under another name, including the Android app ids some apps send as `android-app://<package>` referrers.

### `apps/backend/priv/repo/migrations/20260930010000_create_link_audience.exs`

- **`create table(:link_audience_daily, primary_key: false) do`**: Daily counts of who opens short links, by coarse dimension (country, device class, OS, traffic source, campaign, hour of the week). Counts only: no IPs, user agents or full URLs. `code` has no foreign key so the history outlives the link, like usage_daily. An empty `code` holds account-wide counts that can't be split per link (unique visitors).
- **`create table(:link_visitors, primary_key: false) do`**: Today's visitor hashes, only to tell a new visitor from a returning one. Rows and the salt behind them are deleted once the UTC day is over, so a hash can't be linked across days or back to an address.

### `apps/backend/lib/phemera/usage.ex`

- **`Logger.warning("usage tracking failed: #{Exception.message(error)}")`**: Counting must never break sharing.

### `apps/backend/priv/repo/migrations/20260927050000_create_usage_daily.exs`

- **`create table(:usage_daily, primary_key: false) do`**: Daily counters that outlive the links they describe: counts only, no content, names or URLs.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
