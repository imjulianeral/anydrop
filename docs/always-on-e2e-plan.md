# Always-on E2E for Phemera

## Context

Wormhole’s security/about spec asked for always-on end-to-end encryption, keys that never hit the server, and public Security/About pages. Phemera today is nearby sharing plus `/s/{7-char}` drops; encryption is opt-in Argon2id passwords (`docs/secrets.md`), default uploads are plaintext, and URLs have no fragment key.

End state: every new **text and file** transfer is encrypted in the browser with AES-256-GCM (≤100 MiB / all text) or existing secretstream (larger files). Share URLs are `{origin}/s/{CODE}#{masterKey}`. Nearby peers get the master key ECDH-wrapped to their device key. Optional Secrets password remains a second lock so a leaked URL is not enough. URL-shortener rows (`kind: "url"`) stay plaintext redirects — the destination URL must be visible to redirect. Do not add WebRTC, WebTorrent, RFC 8188, AES-128, writer/reader tokens, Socket, CT/CAA/DNSSEC, or a 24h default TTL (keep 6h).

## File size and Cloudflare R2 (no extra limits)

Encryption must not cap how large a file can be. Cipher choice is a performance split only:

- **Buffered AES-256-GCM** for text and files up to 100 MiB (existing `maxSecretFileBytes`).
- **Streaming libsodium secretstream (XChaCha20-Poly1305)** for every larger file.

Do **not** add a new maximum file size because of encryption. The only size limits that remain are the ones R2 and the existing upload path already have (object size, part size, part count, expiry, lifecycle). If R2 accepts the object, Phemera must encrypt it and store it.

R2 commodities that must keep working for encrypted objects, with no extra restrictions:

- Presigned PUT/GET (single-part and multipart).
- Multipart upload for large objects (existing `apps/backend/lib/phemera/object_store/multipart.ex` and Worker overlay).
- Object lifecycle / expiry (keep 6h transfer TTL; R2 lifecycle stays 8 days).
- Arbitrary object keys and content types on the ciphertext blob (`secret.anyshare` / `application/octet-stream` for files).
- Full object size range R2 already supports for this project. Do not shrink part size, max parts, or max object bytes to make crypto easier.
- Cross-origin signed downloads. Do **not** set COEP/COOP/CORP on the SPA — R2 signed GET/PUT would fail isolation.

How this stays compatible:

- The browser encrypts **before** upload. R2 stores ciphertext only. Signed URLs, multipart, and lifecycle never see plaintext and do not need to know the cipher.
- Stream v3 encrypts in chunks as the file is read (existing OPFS / secretstream path). Multipart parts are ciphertext chunks, not plaintext ranges. Recipients download the full ciphertext (or the stream) and decrypt locally. Do not require R2 byte-range plaintext reads.
- Password is optional on large files too. The old gate “stream only if password is set” is removed. Large files without a password still use secretstream + fragment/wrap key.
- URL-shortener rows stay unencrypted redirects. They are not R2 objects.

## Approach

Deploy **backend migration + API + web client in one release**. Old clients cannot create transfers once `secret` is required.

### 1. Device ECDH identity (nearby key delivery)

No device keypair exists (`LocalDevice` is only `id` / `displayName` / `deviceKind` in `phemera.device`). Add `apps/web/src/lib/device-crypto.ts`:

- `ECDH_STORAGE_KEY = "phemera.device-ecdh"`
- Stored JSON: `{ v: 1, private: string, public: string }` where both strings are **canonical Base64** (`toBase64` / `fromBase64` from `secret-format.ts`) of **PKCS8** (private) and **SPKI** (public) for **P-256**.
- `loadDeviceKeyPair(): Promise<{ publicSpki: string; privateKey: CryptoKey }>` — if storage missing or parse/import fails, `crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])`, export pkcs8+spki, save, return. Import private as `ECDH`, extractable false after reload.
- `wrapMasterKey(masterKey: Uint8Array, recipientSpki: string): Promise<KeyWrap>` — generate ephemeral P-256 pair; `deriveBits` 256 from ECDH(ephemeral, import SPKI); HKDF-SHA-256 (`info` UTF-8 `anyshare:v3:wrap`, salt empty, length 32) → AES-GCM key; encrypt the 32-byte MK with a fresh 12-byte IV, no AAD. Return:
  ```ts
  type KeyWrap = {
    alg: "ecdh-p256-hkdf-aes-gcm";
    ephemeral_public: string; // canonical Base64 SPKI
    iv: string; // canonical Base64, 12 bytes
    ciphertext: string; // canonical Base64, 48 bytes (32+16 tag)
  };
  ```
  Fill ephemeral private material after export of SPKI.
- `unwrapMasterKey(wrap: KeyWrap, privateKey: CryptoKey): Promise<Uint8Array>` — inverse; throw `"Could not unlock this transfer."` on decrypt failure.

**Backend** `apps/backend/priv/repo/migrations/20260922000000_add_device_public_keys.exs`: `alter table(:devices), add :public_key, :text, null: true`.

`Phemera.Accounts.Device`: field `:public_key, :string`; cast it; `validate_public_key/1` — if nil, ok; else canonical Base64 decoding to **exactly 91 bytes** and first byte `0x30`. Reject otherwise with `"is invalid"`.

`Accounts.create_session/2` and `update_device/3`: `maybe_put` `"public_key"` → `:public_key` (identity). Do not require it (old tabs can boot).

`Accounts.peer_json/1` add `public_key: device.public_key` (JSON `null` if unset).

**Web types:** `Peer.public_key: string | null`. `createSession` / `updateDevice` bodies include `public_key` when present.

`AppSessionProvider` boot: `const keys = await loadDeviceKeyPair()` then `createSession({ id, displayName, deviceKind, public_key: keys.publicSpki })`.

Nearby send: if `!selected.public_key`, toast title `"That device needs to reload Phemera"` and return `false` (do not create the transfer).

### 2. v3 content crypto (HKDF + existing ciphers)

Keep v1 `sealText`/`sealFile`/`openSecret` and v2 stream functions for **opening old items only**. New seals are v3.

**Key schedule** (implement `deriveContentKey` in `secret-crypto.ts`; reuse from stream path):

- `MK` = 32 random bytes (`crypto.getRandomValues`).
- If password present: `SK` = existing Argon2id (65536 KiB, 3, 4, 16-byte salt, 32-byte out) as today in `deriveKey`.
- `CK` = HKDF-SHA-256 via Web Crypto: IKM = MK, salt = SK if password else 0-length, `info` UTF-8 `anyshare:v3:content`, 32 bytes, import as AES-GCM (buffered) or raw 32 bytes for secretstream.
- Never send MK or SK to the server. Never put MK in `transfers.secret`.

**AAD buffered v3:**

`anyshare:secrets:3:<text|file>:hkdf-sha256:aes-256-gcm:<nopw|pw>:<salt-or-empty>`

- `<nopw|pw>` is literal `nopw` or `pw`.
- If `nopw`, the last segment is empty (`...nopw:`). If `pw`, last segment is canonical Base64 salt (same as v1).

**AAD stream v3:** same pattern with `secretstream-xchacha20poly1305`, then existing v2 rule: UTF-8 AAD **concat** the 36-byte object prefix (`secret-stream.ts` `additionalData`).

**`Secret` types** in `secret-format.ts` — add:

```ts
export interface KeyWrap {
  /* as above */
}

interface V3Base {
  version: 3;
  kdf: "hkdf-sha256";
  password: boolean;
  salt?: string; // required iff password === true; 16-byte canonical Base64
  wrap?: KeyWrap; // required iff nearby; forbidden on public drops
}

export interface BufferedV3Secret extends V3Base {
  cipher: "aes-256-gcm";
  iv: string; // 12-byte canonical Base64
}

export interface StreamV3Secret extends V3Base {
  cipher: "secretstream-xchacha20poly1305";
}

export type Secret =
  | BufferedSecret
  | StreamSecret
  | BufferedV3Secret
  | StreamV3Secret;
```

`isSecret`: keep v1 (8 keys) and v2 (7 keys) checks. v3: `version === 3`, `kdf === "hkdf-sha256"`, `password` boolean; if password then `salt` valid 16-byte b64 else `salt` absent; if `wrap` present then `alg === "ecdh-p256-hkdf-aes-gcm"` and b64 lengths SPKI 91 / iv 12 / ciphertext 48; buffered has `iv` 12 bytes; stream has no `iv`. Do not use `Object.keys(value).length === N` for v3.

**New symbols** (no equivalent today):

- `sealTextV3(body, opts: { password?: string; recipientPublicKey?: string }): Promise<{ secret: BufferedV3Secret; ciphertext: ArrayBuffer; masterKey: Uint8Array }>`
- `sealFileV3(file, opts)` same with file packing from current `sealFile` (4-byte BE metadata length + JSON + bytes; outer name still `secret.anyshare`).
- `openSecretV3(sealed, masterKey: Uint8Array, password: string | undefined, kind)`
- Stream: `sealStreamV3` / `openStreamV3` in `secret-stream.ts` taking MK + optional password instead of password-only `deriveStreamKey`.

If `recipientPublicKey` set, attach `wrap` from `wrapMasterKey`. If password set, `validateSecretPassword` then Argon2id; `password: true` and include `salt`. If no password, `password: false`, omit `salt`.

Wrong password / bad MK / bad wrap: same user string as v1: `"Could not unlock. Check the password; the Secret may also be damaged."` For missing MK (no fragment, no wrap): `"This link is missing its key. Ask the sender for the full URL, including the part after #."`

**Workers:** extend `SecretTask` / `StreamTask` with `seal-text-v3` | `seal-file-v3` | `open-v3` carrying optional `password`, optional `recipientPublicKey`, and `masterKey` as transferred `ArrayBuffer` on open. Keep v1 actions for old unlocks.

### 3. Always encrypt on send

Change `prepareText` / `prepareFile` in `secrets.ts` — clean cutover, no plaintext branch:

```ts
export const prepareText = async (
  body: string,
  options: { password?: string; recipientPublicKey?: string } = {}
): Promise<{ body: string; secret: Secret; masterKey: Uint8Array }>

export const prepareFile = async (
  file: File,
  options: { password?: string; recipientPublicKey?: string; signal?: AbortSignal } = {}
): Promise<{ file: File; secret: Secret; masterKey: Uint8Array }>
```

Always run v3 seal. `body` is canonical Base64 ciphertext (existing `toBase64`). Files: `new File([ciphertext], "secret.anyshare", { type: "application/octet-stream" })`.

**Call sites (all of them):**

- `share-app.tsx` `sendText` / `sendFiles`: `prepareText(body, { password, recipientPublicKey: selected.public_key ?? undefined })` and same for `withPreparedFile`. After success, `masterKey.fill(0)`.
- `links-page.tsx` text/file create: `prepareText(body, { password })` (no recipient). After `created.short_link` / `completed.short_link`, `rememberLinkKey(code, masterKey)` then `fill(0)`.
- `large-secrets.ts` `withPreparedFile`: change signature to `options` object matching `prepareFile`. If `file.size <= maxSecretFileBytes` **or** buffered path, call `prepareFile`. If `file.size > maxSecretFileBytes`, always use OPFS stream v3 (today the stream path only runs when `password` is set — that gate goes away). Password still optional. `PreparedFile.secret` is required (`Secret`, not `Secret | undefined`).

`createTextTransfer` / `createFileTransfer` already pass `secret` through; they must always send it (TypeScript: `secret: Secret` required on those inputs).

### 4. Backend: require ciphertext; accept v3

`Phemera.Sharing.Secret.validate/1`:

- `nil` secret → add_error `"can't be blank"` (new text/file cannot be plaintext).
- Keep exact v1 map (`@profile` + salt + iv) and v2 map (`@stream_profile` + salt) as today.
- Add v3:
  - `kdf == "hkdf-sha256"`, `version == 3`, `password` boolean.
  - Buffered: `cipher == "aes-256-gcm"` plus `iv` 12-byte canonical b64; ciphertext rules stay the existing v1 text/file limits (`validate_payload`).
  - Stream: `cipher == "secretstream-xchacha20poly1305"`, no iv, `kind == "file"`, existing `@max_stream_bytes` / min 71.
  - `password == true` → require `salt` 16-byte b64; `password == false` → salt must be absent.
  - `wrap` present → `alg`, `ephemeral_public` 91-byte b64, `iv` 12, `ciphertext` 48.
- After profile match: if `get_field(changeset, :recipient_id)` is set and version is 3, **require** `wrap`; if `recipient_id` is nil and version is 3, **reject** `wrap` (`"must not be set for a public drop"` / `"can't be blank"` for nearby).

File v3 still requires filename `secret.anyshare` and `application/octet-stream` (existing `validate_file`).

`Transfer.validate_kind` text max length when secret present stays `87_404`.

Replace test `"keeps ordinary messages unencrypted"` in `apps/backend/test/phemera_web/secrets_test.exs` with `"rejects plaintext text and file creates"` — `create_transfer` without `secret` is `{:error, %Ecto.Changeset{}}`. Add tests: v3 public drop (no wrap) accepted; v3 nearby without wrap rejected; v3 public with wrap rejected; v3 password:false with salt rejected. Keep existing v1/v2 tests.

`PhemeraWeb.ShortLinkController.show`: v3 text has `secret` set, so the existing `%{transfer: %Transfer{secret: secret}} when not is_nil(secret)` clause already 403s `"Open this Secret in the web app."` — no change. Historical plaintext text (no secret) may still 200 until expiry.

**Stream size:** keep the existing `@max_stream_bytes` only if it already matches the R2/upload cap. Do not lower it for v3. Encryption must not introduce a tighter file-size ceiling than plaintext uploads had.

### 5. Fragment URLs and copied links

`shortPageUrl` in `api.ts`:

```ts
export const shortPageUrl = (code: string, masterKey?: Uint8Array) => {
  const base = `${globalThis.location.origin}/s/${code}`;
  if (!masterKey) return base;
  return `${base}#${toBase64Url(masterKey)}`;
};
```

Add `toBase64Url` / `fromBase64Url` in `secret-format.ts` (RFC 4648 URL alphabet, **no padding**). MK is 32 bytes → 43-character fragment. `parseFragmentKey(hash: string): Uint8Array | null` — strip leading `#`; decode; return null if not exactly 32 bytes.

New `apps/web/src/lib/link-keys.ts` (`phemera.link-keys` localStorage map `Record<code, base64url>`):

- `rememberLinkKey(code, masterKey)`
- `loadLinkKey(code): Uint8Array | null`
- `linkPageUrl(code)` = `shortPageUrl(code, loadLinkKey(code) ?? undefined)`

**Copy/display call sites** (grep `shortPageUrl`): `links-page.tsx` `copyLink` and list label, `link-details.tsx` description — use `linkPageUrl(code)` so copies include `#` when this browser created the drop. URL-shortener rows have no key; `linkPageUrl` without a stored key returns `/s/CODE` only (correct). `self-card.tsx` invite copies stay `shortPageUrl(code)` with no key (room URL is not a content key).

If the user copies a file/text drop from another browser where `phemera.link-keys` is empty, the copied URL lacks `#` and the recipient sees the missing-key empty state — no server-side owner wrap.

### 6. Receive / decrypt UX

**Public drop** `short-link-page.tsx`: if `drop.secret` is v3, do **not** show the plaintext `SharedMessage` / filename+`track_download` branches (those stay only for historical `secret == null`). Route v3 into `SecretContent` (and v2 into `LargeSecretContent` as today).

`SecretContent` / `LargeSecretContent`:

- Read `globalThis.location.hash` via `parseFragmentKey` (client only; never send hash to `getShortLink`).
- v3 `password === false`: auto-unlock with MK; no password field. If MK missing, EmptyState title `"This link is missing its key"` and the missing-key sentence above. Do not call download as a raw file (`track_download` is already omitted when `transfer.secret` is set in `short_link_json`).
- v3 `password === true`: keep the password form; unlock uses MK + password. Disable submit until 12+ chars as today.
- v1/v2: unchanged password form; ignore hash.
- On success, reuse the existing opened UI (message copy / file blob download with inner filename).

**Nearby history:** `transferPreview` already returns `"Secret message"` / `"Secret file"` when `transfer.secret` is set — keep that (do not decrypt in the list). Opening a nearby item (`file-preview.tsx`, transfer open path, `SecretContent` used from history): if v3, `unwrapMasterKey(secret.wrap, privateKey)` then `openSecretV3`. If `wrap` missing on a v3 nearby item, toast `"Could not unlock this transfer."` Sender viewing their own outbound nearby item: they are not the wrap recipient; keep showing the Secret label / do not attempt unwrap (sender already knows the plaintext). Only the `recipient_id` device unwraps.

`unlockSecret` in `secrets.ts`: dispatch on `secret.version`; v3 takes `masterKey` + optional password instead of password-only.

### 7. Security headers

Do not set COEP/COOP/CORP on the SPA — R2 signed GET/PUT would fail isolation. Skip HSTS preload registration (ops), CAA, DNSSEC, Qualys, Mozilla Observatory, Socket.

**API (both layers, same values):**

- `Strict-Transport-Security: max-age=31536000; includeSubDomains` — **only when the request is HTTPS** (skip localhost `http://`).
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`

Add `PhemeraWeb.SecurityHeaders` plug and `plug` it in `endpoint.ex` **before** `PhemeraWeb.Cors`. Merge the same keys into `corsHeaders` in `infra/cors.ts` so the Worker overlay does not strip them; apply HSTS only if `request.url` is `https:`.

**SPA:** add `apps/web/public/_headers` (Vite copies `public/`):

```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; worker-src 'self' blob:; connect-src 'self' https: wss: http://127.0.0.1:3000 http://localhost:3000 ws://127.0.0.1:3000 ws://localhost:3000; media-src blob:; upgrade-insecure-requests
```

`connect-src` includes `https:` so unknown R2 hosts work (API URL is not known in a static file).

Move the inline theme IIFE in `apps/web/index.html` to `apps/web/public/theme-init.js` and `<script src="/theme-init.js">` so `script-src 'self'` holds. Do not leave inline JS.

### 8. `/security` and `/about`

New public routes **outside** `_app` (no session), sibling to `s.$code.tsx`:

- `apps/web/src/routes/security.tsx`
- `apps/web/src/routes/about.tsx`

Shared chrome `apps/web/src/components/doc-page.tsx`: `bg-background` article, max-w-2xl, existing Inter/heading scale (`text-3xl font-semibold tracking-tight`), `text-muted-foreground` body, header nav links Home `/`, Security `/security`, About `/about`. No dock. No Wormhole name, no AES-128, no WebRTC, no 24h-only, no ads-tracker third parties to invent.

**`/security` sections (exact claims):**

1. Title: `Security is not a mode.` Lead: Phemera encrypts every message and file in the browser before upload. The server stores ciphertext.
2. `Your files are end-to-end encrypted.` AES-256-GCM for messages and files up to 100 MiB; larger files use libsodium secretstream (XChaCha20-Poly1305). Optional password (Argon2id, 64 MiB, 3 passes, 4 lanes) is a second lock. Encryption does not reduce the maximum file size. Large files still use Cloudflare R2 multipart upload, signed URLs, and object lifecycle.
3. `Keys stay off the server.` Public drops: `{origin}/s/{code}#{key}` — the fragment is not sent to the server. Nearby: the key is wrapped to the recipient device’s P-256 public key. We cannot decrypt.
4. `No ads. No trackers.` The app does not load ad or analytics scripts.
5. `TLS.` Browser ↔ API uses TLS in production. Object storage sees only ciphertext for new text/file transfers.
6. `What we can still see.` Sizes, kinds, device ids, timestamps, expiration, and the public algorithm profile (kdf/cipher/salt). Not plaintext, not the fragment key, not the password.
7. `Limits.` A stolen full link without a password can decrypt. A stolen link **with** a password cannot, without the password. Compromised browsers, extensions, or this site’s JS can still read keys. Expiration does not revoke copies already saved.

**`/about` sections:**

1. `Why end-to-end encryption` — lock vs who holds the key; service-held keys (Dropbox-style) vs Phemera.
2. `A better default` — encryption is on for every send, not a toggle. Nearby devices plus share links. No account email required.
3. `Speed` — share a link as soon as the drop is created; recipients download after the upload finishes (do not claim download-during-upload or P2P). Large files use the same R2 path as before (multipart, signed GET/PUT).
4. `Comparison` (short, factual): WeTransfer/Dropbox do not default to E2E and require identity; Phemera does E2E by default and does not show ads.

Add text links “Security” and “About” in `share-app.tsx` header (next to the device popover) and a discreet row on `links-page.tsx` header. Do not add dock items.

### 9. Threat-model doc

Rewrite the “Behavior and limits” / key-location parts of `docs/secrets.md` to match v3: always-on encryption; fragment key; ECDH wrap; password as second HKDF salt; v1/v2 still opened; URL shorts not encrypted. Keep Argon2id parameter table. State AAD strings and HKDF `info` values from this plan. State that encryption does not add a file-size cap; stream v3 uses the same R2 multipart and object limits as plaintext uploads.

## Critical files & anchors

- `apps/web/src/lib/secret-format.ts` — `Secret` union + `isSecret`; v3 optional `salt`/`wrap` cannot use v1’s `Object.keys.length === 8`.
- `apps/backend/lib/phemera/sharing/secret.ex` — `validate/1` currently allows `nil` and only v1/v2 maps; require secret + v3 wrap XOR public-drop.
- `apps/web/src/lib/api.ts` `shortPageUrl` — today `{origin}/s/${code}` with no hash; all copy buttons go through this or `linkPageUrl`.
- `apps/web/src/components/short-link-page.tsx` — `if (drop.secret)` vs plaintext file UI; v3 must not use `track_download`.
- `apps/web/src/lib/secrets.ts` `prepareText` / `prepareFile` — plaintext early-return is the default today; delete it.

## Verification

Prereq: `alchemy dev` or `mix phx.server` + `nub run dev` in `apps/web` with `VITE_API_URL` set. Run backend tests from `apps/backend`.

1. **HKDF + password (web)** — `apps/web`: `nub run test src/lib/secret-crypto.test.ts`. Add cases: same MK+password → same plaintext; same MK, wrong password → unlock error string; no password: ciphertext decrypts with MK only; v1 `openSecret` still decrypts an existing fixture.
2. **ECDH wrap (web)** — new `src/lib/device-crypto.test.ts`: wrap/unwrap 32-byte MK with two generated keypairs; wrong private key throws `"Could not unlock this transfer."`
3. **Backend reject plaintext** — `mix test test/phemera_web/secrets_test.exs`: creating text `"hello"` without `secret` errors; v3 public drop without wrap 201s and `GET /s/:code` is 403; v3 with `recipient_id` and no wrap errors.
4. **Link fragment (manual)** — Links → Message → send without password → copied clipboard value matches `/s/[A-Z0-9]{7}#[A-Za-z0-9_-]{43}`. Open that URL in a fresh tab: message appears **without** a password field. Open the same `/s/CODE` with hash stripped: title `"This link is missing its key"`. Repeat with password: password field shown; correct password reveals text; wrong password shows the v1 unlock error.
5. **Nearby (manual, two browsers)** — send text without password to the other device: recipient history shows `"Secret message"`, opening reveals plaintext, Network tab POST `/api/v1/transfers` body has `secret.wrap` and no MK. Send with password: recipient must enter it after the wrap unwrap.
6. **Headers** — `curl -sI` production website URL includes `content-security-policy` and `x-frame-options: DENY`. `curl -sI` API URL over https includes HSTS; `http://127.0.0.1` API does not.
7. **Large files / R2** — a file larger than 100 MiB still takes the multipart + stream v3 path. No client or API error that exists only because the file is encrypted. Presigned multipart complete still succeeds. Recipients decrypt after the full ciphertext download.

If Cloudflare.Website.Vite does not serve `public/_headers`, set the same CSP/HSTS/XFO map on the Website worker transform if Alchemy exposes one; if neither works, inject a `<meta http-equiv="Content-Security-Policy">` in `index.html` for CSP only and keep API headers in the Worker — still ship nosniff/XFO via meta is invalid, so then add a tiny `apps/web` `_worker` or Alchemy `transformResponse` rather than dropping XFO.

## Assumptions & contingencies

- URL shortener stays unencrypted (redirects cannot hide `target_url`).
- Default expiry stays 6 hours; R2 lifecycle stays 8 days.
- Existing plaintext and v1/v2 rows remain readable until they expire; only **new** text/file creates are v3.
- `public_key` is optional in the DB so a mixed-version session boot still works; nearby send to a peer without `public_key` is refused in the client.
- If P-256 SPKI import fails in a browser under test, there is no fallback curve — fail session boot with the existing `"Could not join the network"` path.
- Fragment keys live only in `location.hash` + `phemera.link-keys` on the creating browser; no owner-wrap on the server.
- Encryption never tightens R2 object, part, or multipart limits. Stream v3 is the path that keeps large-object R2 features.
