# Large Secrets

Research and implementation plan: September 18, 2026.

Status: implemented. The validation record at the end states the tested scope and remaining production checks.

## Decision

Encrypt large files into temporary browser storage, then reuse the existing uploader. Decrypt downloads one record at a time into a user-selected file.

Keep messages and files up to 100 MiB on the existing AES-GCM path. Larger files use version 2, with Argon2id and libsodium secretstream. This keeps the small-file browser fallback and avoids a second upload system.

The application must never collect a large file into an ArrayBuffer, Blob, or array of chunks. Each read, encryption operation, and write completes before the next record starts.

## Why the old limit exists

Version 1 reads the entire file, builds another buffer for metadata and content, and encrypts that buffer. Downloads collect the entire response before decryption. Memory therefore grows with file size, in addition to Argon2id's 64 MiB workspace.

Changing the limit alone does not solve this problem. The existing multipart uploader already slices disk-backed Files and retries individual parts. Encryption and decrypted downloads need bounded memory.

## Algorithm research

Argon2id derives a key from a password. It does not encrypt content. Keep the fixed profile: 65,536 KiB, three passes, four lanes, a random 16-byte salt, and a 32-byte key. This matches the memory-constrained recommendation in [RFC 9106, section 4](https://www.rfc-editor.org/rfc/rfc9106.html#section-4).

Use **libsodium secretstream with XChaCha20-Poly1305** for large files. Its authenticated sequence detects changed or reordered records. The library manages nonces and rekeying. Our reader must also require the final tag and reject trailing bytes. These properties suit sequential files without a custom AES-GCM nonce protocol. See the [secretstream documentation](https://doc.libsodium.org/secret-key_cryptography/secretstream) and [official JavaScript wrapper](https://github.com/jedisct1/libsodium.js).

This choice concerns the complete streaming construction. It does not imply that AES-GCM is weak. Argon2id remains appropriate for password guessing resistance, independent of file size. Derive once per operation, never once per record.

## Minimal architecture

```text
Upload:   File → worker → encrypted OPFS file → existing uploadFile → object store
Download: object store → worker → authenticated records → chosen file → final commit
```

OPFS is browser-private file storage. Its File handles let the uploader read slices without rebuilding the ciphertext in memory. Writes remain temporary until the writable stream closes. File handles can cross the worker boundary. See the [File System Standard](https://fs.spec.whatwg.org/).

The integration stays small:

```ts
await withPreparedFile(file, password, async (prepared) => upload(prepared));
```

The helper owns staging and cleanup. The callback owns the existing transfer creation and upload. It must finish before cleanup removes the staged file.

Use one exclusive Web Lock for staging and upload. Reject another concurrent large Secret in the same origin with a clear message. Under this lock, remove the previous staging directory before each operation. Remove the directory again in `finally`. A crashed tab releases its lock, so the next operation can remove its leftovers safely. [Web Locks](https://www.w3.org/TR/web-locks/) provides coordination across tabs without a custom lease database.

A cleanup failure does not turn a completed upload into a failed send. The next large operation retries cleanup before encryption.

No new database table, migration, endpoint, upload queue, service worker, or resumable encryption protocol is necessary.

## Version 2 format

The public `secret` map contains exactly seven fields:

```json
{
  "version": 2,
  "kdf": "argon2id",
  "memory": 65536,
  "iterations": 3,
  "parallelism": 4,
  "cipher": "secretstream-xchacha20poly1305",
  "salt": "<canonical base64, 16 bytes>"
}
```

Version 2 applies only to files. The outer filename remains `secret.anyshare`, with `application/octet-stream`. Both client and server reject unknown profiles and extra fields.

The binary object contains:

| Part | Length |
| --- | --- |
| ASCII magic `ANYSECR2` | 8 bytes |
| Secretstream header | 24 bytes |
| Encrypted metadata length, unsigned big-endian | 4 bytes |
| Metadata record, `TAG_MESSAGE` | JSON length + 17 bytes |
| Content records, `TAG_MESSAGE` | 1 MiB plaintext + 17 bytes each, except the tail |
| Empty record, `TAG_FINAL` | 17 bytes |

The metadata JSON contains `filename`, `contentType`, and `byteSize`. Its UTF-8 representation has a 4 KiB limit. Empty files still contain metadata and the empty final record.

Every record uses identical additional authenticated data: the following UTF-8 prefix, followed by the first 36 object bytes.

```text
anyshare:secrets:2:file:argon2id:65536:3:4:secretstream-xchacha20poly1305:<base64-salt>:
```

For plaintext size `N`, metadata size `M`, and record size `C = 1,048,576`, the exact object size is:

```text
N + M + 70 + 17 × ceil(N / C)
```

The overhead is about 0.00162%, plus metadata. The [libsodium header](https://github.com/jedisct1/libsodium/blob/master/src/libsodium/include/sodium/crypto_secretstream_xchacha20poly1305.h) defines the record constants.

Validate lengths before allocation. Metadata determines the exact content record sizes. Reject unsafe integers, excess metadata, early final tags, missing records, changed records, and bytes after the final record. Network chunks need not match record boundaries.

## Upload flow

1. Validate the password, metadata, and exact encrypted size before reading the file.
2. Require HTTPS, workers, OPFS, and Web Locks for large Secrets.
3. Acquire the staging lock and remove leftover ciphertext.
4. Compare the estimated available storage with the encrypted size.
5. Encrypt sequential slices in a worker and await each disk write.
6. Close the temporary file and terminate the worker.
7. Create the transfer using the encrypted size, then call the existing uploader.
8. Remove the staged ciphertext after success, cancellation, or error.

Storage estimates are advisory. Handle quota failures during writes and never fall back to a large memory buffer. The local storage requirement is approximately one encrypted file, plus browser overhead. This extra disk pass and delayed upload are deliberate simplicity tradeoffs.

Multipart retries read the same ciphertext from disk. They never re-encrypt a part. Existing parallel uploads, signing, ETag checks, completion retries, and remote cleanup remain in place.

## Download flow

Unlock reads and authenticates only the metadata, then cancels that response. Show the original filename and size. Keep the password in component memory until lock, successful save, or unmount.

Request bytes `0–4148` for metadata. This bounds the response on servers that support byte ranges. If a server ignores the range, cancel after metadata validation. A single byte range is a CORS-safelisted header in the [Fetch Standard](https://fetch.spec.whatwg.org/#cors-safelisted-request-header).

The Save button opens the native picker immediately, using the original filename. A new worker derives the key again and downloads from the beginning. It compares the authenticated header with the unlocked header. This small repeated KDF cost avoids keeping a worker or network connection alive while the user chooses a destination.

The worker writes each authenticated record to the destination's temporary writable stream. It closes the stream only after the expected length, empty final record, and EOF all pass. Any error or cancellation aborts the writable stream. An existing destination must remain unchanged. A newly selected destination can leave an empty placeholder.

The picker requires a user gesture, so it must precede asynchronous work in the Save handler. Browser support is feature-detected. See [Chrome's File System Access guidance](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access).

Browsers without streaming file-save support show a clear unsupported message before downloading a version 2 file. Version 1 files retain their existing bounded Blob download. Do not add a service worker or plaintext OPFS fallback.

Use cancellation during encryption, upload, and download. Show separate encryption and upload progress. Use activity timeouts for streaming work, not a two-minute total-file deadline. Expired download URLs return a refresh instruction. Retrying starts from the beginning.

## Limits and deployment

The encrypted size must fit the existing object-store limit: `5 × 1024⁴ − 5 × 1024³` bytes. This includes authentication overhead. Multipart parts remain below 10,000. These are service limits, not a promise that every browser has enough local storage. See [R2 limits](https://developers.cloudflare.com/r2/platform/limits/).

Backend validation accepts the fixed version 2 file profile through the existing JSON field. Deploy backend support before the frontend. Retain version 1 validation. Unknown encryption metadata must never become an ordinary plaintext event.

Passwords, keys, filenames, and MIME types remain outside API payloads and staging storage. Only ciphertext enters OPFS and the object store. Chosen download destinations necessarily contain plaintext. This design does not provide secure disk erasure, sender identity authentication, or protection from compromised browser code.

## Verification and completion criteria

- Round-trip empty files, Unicode metadata, binary data, exact record boundaries, and partial final records.
- Reject wrong passwords, changed metadata, bad profiles, corruption, missing final records, reordered records, duplicate records, and appended bytes.
- Fragment network input across every header and record boundary. Keep reads and writes sequential under a slow destination.
- Verify exact size arithmetic near the storage ceiling without allocating terabytes.
- Verify writer abort on authentication failure, cancellation, and disk errors. Verify successful close only after EOF.
- Verify OPFS cleanup, quota errors, lock contention, upload retries, and cancellation in a real browser.
- Run frontend tests, type checks, production build, backend Secrets tests, and relevant formatting/lint checks.
- Exercise a file larger than 100 MiB through browser workers and disk handles. Compare larger generated streams for bounded memory.

Production acceptance additionally needs representative low-memory devices and real R2 uploads. Record measured sizes and browser versions rather than claiming the theoretical maximum was tested.

## Deferred work

Do not implement upload resume, random access, configurable chunks, multiple cipher choices, cross-tab queues, or plaintext previews. Consider direct streaming multipart only if measured staging costs justify replacing the current uploader. That alternative needs retry buffers and more complex failure handling.

## Implementation and validation record

The implementation uses `libsodium-wrappers@0.8.4` and the existing `hash-wasm@4.12.0`. The wrapper loads only inside the large-file worker.

| Area | Files |
| --- | --- |
| Public profiles and record sizes | `apps/web/src/lib/secret-format.ts`, `secret-stream-format.ts` |
| Record encryption and parsing | `apps/web/src/lib/secret-stream.ts` |
| Worker and temporary storage | `apps/web/src/lib/secret-stream.worker.ts`, `large-secrets.ts` |
| Unlock, save, and cancellation | `apps/web/src/components/large-secret-content.tsx` |
| Existing upload integration | `apps/web/src/components/share-app.tsx`, `links-page.tsx` |
| Server validation | `apps/backend/lib/phemera/sharing/secret.ex` |

Automated checks cover 75 frontend tests and 53 backend tests. TypeScript checks and the production build pass. The new files pass targeted lint checks with one existing, unavailable preset rule excluded. The normal lint command remains blocked by the preset's unknown `react/react-compiler` rule. Existing page files also contain unrelated lint findings.

Browser checks used Chromium 152.0.7977.75 on Linux:

- A 129 MiB + 3-byte file passed encryption, multipart upload, download, and full byte verification.
- A local test server rejected one upload part once. The existing uploader retried that part successfully.
- Cancellation preserved an existing destination. Staging cleanup passed after success, cancellation, and an injected upload failure.
- Quota refusal, orphan cleanup, lock contention, and save-capability detection passed.
- The UI passed wrong-password, unlock, save, original-filename, and relock checks.
- The picker adapter returned a real disk handle and checked user activation. The operating system's picker dialog was not automated.

The production worker also processed 129 MiB and 1 GiB files. Both cases verified every recovered byte. The following samples measured total Chromium renderer RSS, including workers and browser overhead:

| Plaintext size | Encryption peak | Decryption peak | Encryption time | Decryption time |
| --- | --- | --- | --- | --- |
| 129 MiB | 515 MiB | 670 MiB | 1.00 s | 0.97 s |
| 1 GiB | 522 MiB | 582 MiB | 6.38 s | 6.12 s |

Encryption baselines were 423 MiB and 426 MiB. These single-run samples support bounded growth, not a fixed memory budget or portable speed guarantee. Browser allocation and garbage collection explain some variation.

Real R2, constrained mobile devices, and multi-terabyte transfers remain untested. The theoretical service ceiling must not become a tested-size claim. Before production rollout, verify these target environments and deploy backend support first.
