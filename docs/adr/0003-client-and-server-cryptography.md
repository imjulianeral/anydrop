# ADR 0003: Client and server cryptography

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Browsers and the backend share key-derivation and sealing formats. Some constants can never change without breaking existing data.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/lib/device-crypto.ts`

- **`if (navigator.locks)`**: Web Locks prevent two fresh tabs from publishing different identities.
- **`info: new TextEncoder().encode("anyshare:v3:wrap")`**: Kept from before the rename; changing it breaks existing wraps.

### `apps/web/src/lib/secret-crypto.ts`

- **`info: encoder.encode("anyshare:v3:content")`**: The anyshare: labels predate the rename; changing them breaks every existing Secret.

### `apps/web/src/lib/secret-stream.ts`

- **`bytes`**: Await each write to keep only one plaintext record in flight.

### `apps/backend/lib/phemera/device_crypto.ex`

- **`wrapping_key`**: Web Crypto's ECDH deriveBits(256) is the shared point's x-coordinate, which is what :crypto.compute_key returns.
- **`hkdf`**: HKDF-SHA256 with an empty salt (RFC 5869: a zero-filled key) and one 32-byte output block.

### `apps/backend/lib/phemera/device_keys.ex`

- **`unseal`**: Fails after secret_key_base is rotated: the stored key can't be recovered.

### `apps/backend/priv/repo/migrations/20260930020000_create_device_keys.exs`

- **`change`**: Private keys the server holds for assistant devices (the MCP server), so it can encrypt and decrypt their transfers. Browser devices never appear here: their keys stay in the browser. Encrypted at rest with a key derived from the endpoint's secret_key_base.

### `apps/backend/test/phemera/device_crypto_test.exs`

- **`@fixture "test/fixtures/browser_sealed.json" |> File.read!() |> Jason…`**: Sealed by the web app's secret-crypto.ts, so these prove the two implementations agree. apps/web/src/lib/server-sealed.test.ts checks the other direction.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
