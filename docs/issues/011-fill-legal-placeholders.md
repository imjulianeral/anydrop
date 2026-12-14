# Appoint GDPR/UK GDPR Art. 27 representatives and fill the legal placeholders

**Labels:** legal, launch-blocker

## Where

`apps/web/src/lib/legal.ts`: `EU_REPRESENTATIVE` (and any other bracketed placeholder matched by `LEGAL_PLACEHOLDER`). The build warns while any remain (`apps/web/build/seo.ts`).

## Problem

The privacy notice publishes placeholder text where Art. 27 requires a named representative. This is required for as long as Phemera serves people in the EU or UK without an establishment there.

## Suggested fix

Appoint the EU and UK representatives and fill in their names and addresses. Then turn the build warning into an error, so a placeholder can't ship again.

## Done when

`LEGAL_PLACEHOLDER` matches nothing in `legal.ts`, and the build fails if one comes back.
