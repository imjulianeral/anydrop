# End-to-end encryption

Phemera encrypts every new message and file in the browser before upload. The server stores ciphertext and a public encryption profile. New shares do not add a password. The master key in the link fragment, or the device wrap for nearby sharing, is the lock.

A shortened URL can require a password before it opens. That destination stays plaintext because the server must read it to redirect. The server stores a PBKDF2-HMAC-SHA256 verifier, not the password, and withholds the destination until the password is correct.

## Version 3

Each transfer gets a random 32-byte master key (MK). Messages and files up to 100 MiB use AES-256-GCM. Larger files use libsodium secretstream with XChaCha20-Poly1305.

New version 3 items set `password` to false and omit the salt. Older items can still use a password as a second lock. The browser derives that 32-byte password key (SK) with these fixed Argon2id parameters:

| Parameter | Value                        |
| --------- | ---------------------------- |
| Version   | Argon2id 1.3                 |
| Memory    | 65,536 KiB (64 MiB)          |
| Passes    | 3                            |
| Lanes     | 4                            |
| Salt      | 16 random bytes per transfer |
| Output    | 32 bytes                     |

The content key (CK) is HKDF-SHA-256 with MK as input, SK as salt, and `anyshare:v3:content` as `info`. Without a password, HKDF uses an empty salt. The output is 32 bytes for either cipher. MK and SK never enter an API request or `transfers.secret`.

Buffered encryption uses a random 12-byte IV and a 128-bit authentication tag. The authenticated additional data (AAD) is UTF-8:

```text
anyshare:secrets:3:<text|file>:hkdf-sha256:aes-256-gcm:<nopw|pw>:<salt-or-empty>
```

The password marker is the literal `nopw` or `pw`. Without a password, the string ends in `nopw:`. With a password, the final segment is the canonical Base64 salt.

Stream AAD is the following UTF-8 string followed immediately by the 36-byte object prefix:

```text
anyshare:secrets:3:file:hkdf-sha256:secretstream-xchacha20poly1305:<nopw|pw>:<salt-or-empty>
```

Stream v3 retains the existing `ANYSECR2` object prefix and record framing. Its authenticated profile distinguishes v3 from v2. Records contain encrypted metadata, file chunks, and a final authentication tag. Saving succeeds only after the final record and EOF pass validation.

Messages store canonical Base64 ciphertext in `body`. Buffered files encrypt a four-byte big-endian metadata length, JSON metadata, and the original bytes. Stream metadata includes the original byte count. Both formats hide the filename and MIME type. The outer filename is `secret.anyshare`; the outer MIME type is `application/octet-stream`.

## Where keys live

Public drop URLs use `{origin}/s/{code}#{key}`. The fragment contains the 32-byte MK as 43 Base64url characters without padding. Browsers do not send fragments in HTTP requests. The creating browser stores each link key in the `phemera.link-keys` localStorage map.

Copies from that browser include the fragment. Another browser without the stored key cannot reconstruct the full URL from the server. The receiver shows a missing-key message when neither the fragment nor a local link key is available. There is no server-side owner wrap or key recovery.

Nearby devices publish a P-256 ECDH public key. The browser stores its private PKCS8 key and public SPKI key in `phemera.device-ecdh`. Both use canonical Base64. Reloaded private keys are non-exportable Web Crypto keys, but the stored private bytes remain accessible to this origin's JavaScript.

For each nearby transfer, the sender creates an ephemeral P-256 key pair and derives 256 ECDH bits with the recipient public key. HKDF-SHA-256 uses those bits, an empty salt, and `anyshare:v3:wrap` as `info`. The output is an AES-256-GCM wrapping key. A random 12-byte IV encrypts MK without AAD.

The server stores the ephemeral public key, IV, and 48-byte wrapped MK in `secret.wrap`. Only the recipient device unwraps it. Outbound history retains the generic Secret label. A device without a public key must reload before it can receive new transfers.

Older secret passwords stay in component or worker memory and do not enter URLs, API requests, or browser storage. A short-link password is sent once so the server can check it, then discarded. It is not stored. Raw key buffers are cleared when their operation ends. JavaScript and CryptoKey objects cannot guarantee complete memory erasure.

## Behavior and limits

- New shares do not ask for a password. Older password-protected items still open with the password the sender shared separately. Short-link passwords require 12–1024 characters.
- Messages support 64 KiB of UTF-8 text. File metadata supports 4 KiB.
- The 100 MiB threshold selects a cipher; it is not a maximum file size.
- Encryption adds no separate object-size cap. Ciphertext uses the existing R2 object, multipart part-size, and part-count limits.
- Large files use the existing R2 multipart upload and signed GET/PUT paths. Browser storage must hold the staged ciphertext.
- Large uploads require OPFS and Web Locks. Large downloads require native file-save support. Unsupported browsers show an error.
- Recipients download and decrypt on their device. They do not request plaintext byte ranges from R2.
- A metadata-only request reads encrypted records. Saving then reads the full ciphertext and verifies every record before committing the file.
- The default transfer lifetime remains six hours. The R2 object lifecycle remains eight days.
- Existing plaintext rows remain readable until expiry. The client still opens v1 AES-GCM and v2 secretstream password items.
- New text/file creates require an encryption profile with `password: false`. The API retains validation for fixed v1/v2 profiles; the new client only seals v3.
- Decrypted downloads use binary blobs or a file writer. The app does not preview active HTML or SVG in its origin.

The browser requires HTTPS or localhost, Web Crypto, WebAssembly, and workers. The SPA CSP permits WebAssembly through `'wasm-unsafe-eval'` for Argon2id and libsodium. It still blocks inline JavaScript and JavaScript string evaluation. The external theme initializer works with this policy. Cross-origin isolation headers remain unset so signed R2 URLs keep working.

## Content safety

The sender's browser hashes each file's plaintext while it encrypts it. It sends the MD5 and SHA-256 digests with `POST /api/v1/transfers/:id/complete`. The server matches them against known-bad hash lists before it marks the upload as stored. Messages are not hashed.

- A missing or malformed `signals` object returns 422 and the upload stays pending.
- On a match, the server aborts the multipart upload or deletes the object and sets the transfer to `blocked`. It records the matching digest, list, and category in `moderation_events` and returns 451. Blocked transfers never reach recipients or short links.
- The server does not store digests from clean uploads.
- MalwareBazaar's recent SHA-256 export syncs hourly when `MALWARE_BAZAAR_AUTH_KEY` is set. Other lists (NCMEC, StopNCII, GIFCT) are imported with `mix moderation.import` or `Phemera.Release.import_hashes/4` until their automated feeds are approved.
- PDQ perceptual hashes are accepted and matched (Hamming distance ≤ 31), but the browser does not compute them yet.

Short-link destinations are plaintext, so the server checks them with the Google Web Risk Lookup API when `WEB_RISK_API_KEY` is set. A flagged URL is rejected and recorded. If Web Risk is unreachable, link creation fails open.

Hash matching only binds unmodified clients. A patched client can omit or forge digests. Digests also let the server confirm that a file equals one it already knows, but not read unknown content.

## Threat model

The server can see encrypted sizes, transfer kinds, device IDs, timestamps, expiration, access counts, the public encryption profile, and at upload time the plaintext file digests described above. It cannot read new message content, file names, or file bytes without the key. URL shortener destinations are an exception.

A full link grants access to a new message or file. Older items can still require a password as a second lock. With a full link and ciphertext, an attacker can guess those older passwords offline. Without MK, the password alone cannot decrypt v3 content.

Compromised devices, browser extensions, or application JavaScript can read plaintext and keys. The server distributes nearby public keys; the app does not verify them out of band. A malicious server that substitutes those keys can intercept future transfers. This protocol does not authenticate the sender against replacement of an entire item.

Expiration stops future server access. It cannot revoke copies or keys that a recipient already saved.

## Deployment and verification

Deploy the database migration, API, and web client together. Old clients cannot create plaintext transfers after the API cutover.

From `apps/backend`, run:

```sh
rtk proxy mix ecto.migrate
rtk proxy mix test
```

From `apps/web`, run:

```sh
rtk proxy nub run test
rtk proxy nubx tsc --noEmit
rtk proxy nub run build
```

Tests cover key wrapping, HKDF, passwords, tampering, stream completion, legacy decryption, API validation, headers, link keys, expiration, and multipart uploads. Production verification must also check HTTPS headers, cross-origin R2 transfers, and two-device sharing.
