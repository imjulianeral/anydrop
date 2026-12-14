# Don't revoke QR download URLs on a fixed 1 s timer

**Labels:** bug-risk, frontend

## Where

`apps/web/src/components/link-qr-code.tsx`: `setTimeout(() => URL.revokeObjectURL(href), 1000)` after clicking a temporary `<a download>`.

## Problem

The 1-second delay is a guess. On a slow device or a large PNG, the URL can be revoked before the download starts, and the download fails without any error.

## Suggested fix

Revoke on the next `visibilitychange` or `focus` event, or on component unmount. Alternatively, keep one object URL per format in state and revoke it when the code changes.

## Done when

No fixed timer decides the object URL's lifetime.
