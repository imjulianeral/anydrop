# Decide when to drop the AnyShare → Phemera migration code

**Labels:** tech-debt, cleanup

## Where

- `apps/web/src/lib/legacy-storage.ts`: moves `anyshare.*` localStorage and sessionStorage keys and deletes the old OPFS staging directory.
- `apps/web/public/theme-init.js`: reads `anyshare.theme` as a fallback.
- `apps/backend/lib/phemera_web/plugs/auth_session.ex`: accepts the `_anyshare_account` cookie (`@legacy_cookie`).

## Problem

This is migration code for the rename, and nothing says when it can go. Note that the `anyshare:v3:*` HKDF labels in `device-crypto.ts` and `secret-crypto.ts` are **not** part of this issue. They are permanent (ADR 0003).

## Suggested fix

Pick a cutoff, such as the longest session lifetime plus the longest link expiry after the rename shipped. Then delete the three migrations above together.

## Done when

No code reads `anyshare.*` storage keys or the `_anyshare_account` cookie.
