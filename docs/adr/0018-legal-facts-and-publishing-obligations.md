# ADR 0018: Legal facts and publishing obligations

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

`apps/web/src/lib/legal.ts` holds the facts that the privacy notice and terms publish.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/lib/legal.ts`

- **`LEGAL_PLACEHOLDER`**: * * Facts the privacy notice and the terms of service publish about who runs * Phemera. Fill in the bracketed placeholders before the notice goes live; the * build warns while any remain (build/seo.ts). The notice's text lives in * src/components/docs/privacy-page.tsx (English) and privacy-page-es.tsx * (Spanish); retention periods there must match apps/backend's * Phemera.Retention. The terms live beside it in terms-page.tsx and * terms-page-es.tsx; what they say about plans and billing must match * Phemera.Plans and Phemera.Billing.
- **`CONTROLLER`**: * * The controller ("responsable"): an individual. The notice gives no street * address; it says Phemera operates remotely and is established in Mexico.
- **`PRIVACY_EMAIL`**: * Forwarded to the controller by Cloudflare Email Routing (infra/email.ts).
- **`MERCHANT_OF_RECORD`**: * * Creem sells paid plans as merchant of record: the legal seller, which * charges the buyer, handles sales tax and VAT, and issues the invoice. From * Creem's Buyer Terms and privacy notice; check them when these change.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
