# ADR 0004: Transfers, uploads and link content

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Files and messages are encrypted in the browser, uploaded to R2 (multipart for large files) and shared to devices, groups or short links. These records cover size limits, streaming and safety choices.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/components/shared-payload.tsx`

- **`useSharedPayload`**: * * What another app shared into the installed app, routed to the first device * or group picked: files open the file composer, text opens a message. It * stays until that composer closes or the person discards it.

### `apps/web/src/lib/share-target.ts`

- **`SHARE_CACHE`**: * * Files and text shared into the installed app from another app's share * sheet. The service worker receives the share as a form POST and parks it in * Cache Storage, which both the worker and the page can reach; the page takes * it on load and removes it. Nothing leaves the device until the person picks * a recipient and sends it, encrypted, like any other drop.
- **`sharedText`**: * * One message from the share sheet's title, text and url fields. Apps fill * them inconsistently: many repeat the URL inside the text, and a title is * only worth keeping when there is no text.

### `apps/web/src/lib/zip.ts`

- **`madeByUnix`**: "Made by" Unix with regular 0644 files: unzip then keeps UTF-8 names as-is instead of converting from a DOS code page, and extracts readable files.
- **`buildZip`**: * * Lays out an uncompressed (stored) zip around the entries' data. The data * blobs are referenced, not copied, so a bundle of large files stays cheap. * ZIP64 records are added only where sizes, offsets, or counts need them.
- **`bundleFiles`**: * * Packs files into one zip for a single link. Each file is read once to get * its CRC-32 and the plaintext hashes moderation matches against.

### `apps/web/src/components/create-link-panel.tsx`

- **`bundle`**: Several files travel as one zip so they share one link and key.

### `apps/web/src/components/expiration-options.tsx`

- **`canBePermanent`**: Only shortened URLs can be permanent; other kinds fall back to the default.

### `apps/web/src/components/large-secret-content.tsx`

- **`handle`**: The picker must run in the click handler, before other asynchronous work.
- **`metadataRequested`**: Password-free Secrets read their metadata on mount, so the picker opens with the real filename. The read is free on links (see `short_link_controller.ex`) and on device transfers (they count only with `save=1`).

### `apps/web/src/components/secret-content.tsx`

- **`url`**: Download as binary so decrypted HTML and SVG cannot execute in this origin.

### `apps/web/src/lib/large-secrets.ts`

- **`void removeStaging(root).catch(() => null);`**: Deleting the staging file can hang if the browser still holds it.
- **`resolve(result);`**: A completed disk commit wins a cancellation that arrives afterward.

### `apps/web/src/lib/link-design.ts`

- **`LINK_IMAGE_TYPES`**: * The formats the server accepts; it checks the bytes, not this list.

### `apps/web/src/lib/send-batch.ts`

- **`fits`**: Bound concurrency, memory, and temporary disk use: at most one staged file, and in-memory encryption only while it fits the byte budget.

### `apps/web/src/lib/upload.ts`

- **`}`**: The bucket lifecycle removes parts if cleanup cannot reach the backend.
- **`multipartRanges`**: * * Byte ranges for each part of an R2 multipart upload, after checking the * backend's plan against R2's limits (5 MiB to 5 GiB parts, at most 10,000).
- **`etag`**: Each attempt signs just this part, so long uploads never depend on old URLs.

### `apps/web/src/lib/use-send-transfers.ts`

- **`fileConcurrency`**: Small files upload side by side; in-memory encryption stays within about one large file's worth of plaintext, as it did when uploads ran one at a time.

### `apps/backend/lib/phemera/device_sharing.ex`

- **`check_stored_size`**: Ciphertext adds the 4-byte length, the name metadata and the 16-byte tag.

### `apps/backend/priv/repo/migrations/20260930000000_allow_permanent_short_links.exs`

- **`change`**: A NULL expires_at means the link never expires. Only shortened URLs may be permanent; links to transfers always follow their transfer's lifetime.

### `apps/backend/lib/phemera/object_store.ex`

- **`@local_prefixes ~w(transfers link-designs)`**: Top-level folders local storage holds. The unauthenticated local blob routes only reach transfers; link designs are written by the server.
- **`@local_grant_salt "local-blob"`**: Local blob URLs carry a signed grant, the way R2 URLs carry a signature.
- **`url =`**: Signing the length makes R2 refuse a body of any other size, so the size the plan was charged for is the size that gets stored. Browsers set Content-Length from the body, so the client sends only Content-Type.

### `apps/backend/lib/phemera/object_store/multipart.ex`

- **`case verify_object(transfer, parts) do`**: A lost completion response can leave the object complete in R2. HEAD also checks the declared size before the transfer becomes visible.
- **`presign_part`**: Each part URL signs `content-length` for that part's exact size (`part_bytes/2`: `upload_part_size`, or the remainder for the last part), for the same reason single uploads sign it: the size the plan was charged for is the size R2 will store. The browser splits parts with the same formula and sets `Content-Length` itself, so the returned headers stay empty.

### `apps/backend/lib/phemera/uploads.ex`

- **`if transfer.upload_id`**: Best effort: the bucket lifecycle removes anything a failed cleanup leaves behind.
- **`check_stored_size`**: Plan limits were charged for the declared size, so a single upload only counts once the stored object is exactly that size (multipart checks its own in `Multipart.complete/2`).

### `apps/backend/lib/phemera_web/controllers/api/v1/local_blob_controller.ex`

- **`conn`**: Stored files are ciphertext the app decrypts, never pages to render.

### `apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex`

- **`metadata_range`**: For a streamed Secret larger than 8 KiB, a `Range: bytes=0-N` request with N below 8192 is a metadata read: the API returns those bytes itself (206) and counts nothing. Any other request, including any range on a smaller or unencrypted file, is a counted download redirected to R2, so the free read can never return a whole file.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
