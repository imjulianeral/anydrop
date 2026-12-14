# Plan 004: Each multipart part URL is signed for that part's exact byte length

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Precondition**: plan 001 is done and the owner has committed the working tree. Check: `git ls-files apps/web/src/components/docs | wc -l` prints `6` or more. If it prints `0`, STOP.
>
> **Drift check (run first)**: from `apps/backend`, run `grep -n 'headers: %{}' lib/phemera/object_store/multipart.ex` (expect one match, inside `presign_part`) and `grep -n 'assert query\["X-Amz-SignedHeaders"\] == "host"' test/phemera_web/multipart_upload_test.exs` (expect one match). Compare the excerpts below with the live code; STOP on a mismatch.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW–MED (touches the upload path for every file over 64 MiB; see STOP conditions)
- **Depends on**: plans/001-stop-gitignore-hiding-source-and-adrs.md (and the owner's commit after it)
- **Category**: security
- **Planned at**: commit `202199fc4` plus the uncommitted working tree as of 2026-12-14

## Why this matters

Plan limits (max file size, team storage, the free tier's daily bytes) are charged against the size a client **declares** when it creates a transfer. For single-PUT uploads the server signs `content-length` into the R2 URL, so R2 refuses any body of a different size. ADR 0004 records this as a deliberate rule: _"Signing the length makes R2 refuse a body of any other size, so the size the plan was charged for is the size that gets stored."_

Multipart part URLs (every file over 64 MiB) sign only `host`. A client can declare a small file, then push up to R2's per-part maximum into each part: up to `part_count × 5 GiB` stored for up to 24 hours, until the bucket lifecycle aborts the upload. Completion later fails its size check, but the storage was already used and billed. This plan makes multipart parts follow the same rule as single uploads.

## Current state

- `apps/backend/lib/phemera/object_store/multipart.ex`:
  - Lines 7–10 and 24–25:
    ```elixir
    @threshold 64 * 1024 * 1024
    @part_size 16 * 1024 * 1024
    @mib 1024 * 1024
    @max_parts 10_000
    ...
    def part_count(transfer),
      do: div(transfer.byte_size + transfer.upload_part_size - 1, transfer.upload_part_size)
    ```
  - Lines 38–57, the function to change:
    ```elixir
    def presign_part(transfer, number) when is_integer(number) and number > 0 do
      if number <= part_count(transfer) do
        with {:ok, config} <- ObjectStore.r2_config() do
          {:ok,
           %{
             url:
               Signer.presign(config, :put, transfer.r2_key,
                 query: [{"uploadId", transfer.upload_id}, {"partNumber", to_string(number)}]
               ),
             headers: %{}
           }}
        else
          _ -> {:error, :storage_unavailable}
        end
      else
        {:error, :invalid_parts}
      end
    end

    def presign_part(_transfer, _number), do: {:error, :invalid_parts}
    ```
- **The exemplar to match**: `apps/backend/lib/phemera/object_store.ex:25-33` (`presign_put`, single uploads) signs the length through `headers:`:
  ```elixir
  url =
    Signer.presign(config, :put, key,
      expires: @presign_ttl_seconds,
      headers: [
        {"content-type", content_type},
        {"content-length", Integer.to_string(byte_size)}
      ]
    )

  %{url: url, headers: %{"Content-Type" => content_type}}
  ```
  Note that `content-length` is signed but **not** returned in the `headers` map the browser receives. Browsers forbid scripts from setting `Content-Length` and always send it from the body. Keep that pattern: multipart's returned `headers` map stays `%{}`.
- `Signer.presign/4` (`lib/phemera/object_store/signer.ex:17-49`) puts every entry of `headers:` into `X-Amz-SignedHeaders`, sorted, with `host`.
- **Client contract — must not change**: `apps/web/src/lib/upload.ts` splits the file into parts with the server's `part_size`. Part _i_ (0-based) covers bytes `[i × part_size, min((i + 1) × part_size, file.size))`, so every part is exactly `part_size` bytes except the last, which holds the remainder. The server-side formula below gives exactly the same lengths, provided `file.size == transfer.byte_size`. Completion already requires that, since `Multipart.complete` checks the stored object's size against `byte_size`.
- Existing tests: `apps/backend/test/phemera_web/multipart_upload_test.exs`. Module attributes: `@bytes 64 * 1024 * 1024 + 1` (so 5 parts: four of 16 MiB and a final 1-byte part), `@part_size 16 * 1024 * 1024`, `@max_bytes 5 * 1024 * 1024 * 1024 * 1024 - 5 * 1024 * 1024 * 1024`. Lines 113–117 of the test currently pin the gap:
  ```elixir
  query = target.url |> URI.parse() |> Map.fetch!(:query) |> URI.decode_query()
  assert query["uploadId"] == "upload+/="
  assert query["partNumber"] == "5"
  assert query["X-Amz-SignedHeaders"] == "host"
  assert target.headers == %{}
  ```
  The test at line 154 ("grows parts at the 10,000-part boundary and signs the final part of a maximum-size file") builds a maximum-size transfer with 9,996 parts of 524 MiB.

Conventions: no prose comments in code (ADR 0001; the comment ratchet fails the build). Public functions in this module have no `@doc` (`@moduledoc false`), so add none.

## Commands you will need

Run from `apps/backend`. Tests need PostgreSQL on `localhost:51214` (default in `config/test.exs`) or `TEST_DATABASE_URL`. With Docker: `docker run -d --rm -p 51214:5432 -e POSTGRES_PASSWORD=postgres postgres:18.6-alpine`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Target tests | `mix test test/phemera_web/multipart_upload_test.exs` | 0 failures |
| Format | `mix format --check-formatted` | exit 0 |
| Compile | `mix compile --warnings-as-errors` | exit 0 |
| Full gate (repo root) | `nub run verify` | exit 0 |

## Scope

**In scope**:

- `apps/backend/lib/phemera/object_store/multipart.ex` (`presign_part/2`, plus a new `part_bytes/2`)
- `apps/backend/test/phemera_web/multipart_upload_test.exs`
- `docs/adr/0004-transfers-uploads-and-link-content.md` (one bullet under the `multipart.ex` heading)

**Out of scope**:

- `apps/web/src/lib/upload.ts` and anything else under `apps/web`. The browser already sends the right `Content-Length`; no client change.
- `object_store.ex` `presign_put` (single uploads are already correct).
- `Signer`. It already supports signed headers.
- Changing `@part_size`, `@threshold`, `@max_parts` or the part-size formula.

## Git workflow

- Branch: `advisor/004-sign-multipart-part-sizes`
- One commit, e.g. `fix: sign content-length on multipart part URLs`
- Do not push or open a PR unless told to.

## Steps

### Step 1: Write the failing tests

In `test/phemera_web/multipart_upload_test.exs`:

1. In the test "starts once and signs only valid parts for the stored upload" (around line 101), change `assert query["X-Amz-SignedHeaders"] == "host"` to `assert query["X-Amz-SignedHeaders"] == "content-length;host"`. Leave `assert target.headers == %{}` as it is.
2. Add a new test:
   ```elixir
   test "signs each part for its exact length, with the remainder in the last part", %{
     transfer: transfer
   } do
     assert Multipart.part_count(transfer) == 5

     for number <- 1..4,
         do: assert(Multipart.part_bytes(transfer, number) == @part_size)

     assert Multipart.part_bytes(transfer, 5) == 1
   end
   ```
3. In the test "grows parts at the 10,000-part boundary and signs the final part of a maximum-size file" (around line 154), after `assert Multipart.part_count(transfer) == 9996`, add:
   ```elixir
   assert Multipart.part_bytes(transfer, 1) == 524 * 1024 * 1024
   assert Multipart.part_bytes(transfer, 9996) == @max_bytes - 9995 * 524 * 1024 * 1024
   ```

**Verify**: `mix test test/phemera_web/multipart_upload_test.exs` → fails: the signed-headers assertion (still `"host"`) and the `part_bytes` calls (undefined function). Every other test in the file passes.

### Step 2: Add `part_bytes/2` and sign the length

In `lib/phemera/object_store/multipart.ex`:

1. Directly below `part_count/1`, add:
   ```elixir
   def part_bytes(transfer, number) do
     min(transfer.upload_part_size, transfer.byte_size - (number - 1) * transfer.upload_part_size)
   end
   ```
2. In `presign_part/2`, pass the length as a signed header:
   ```elixir
   Signer.presign(config, :put, transfer.r2_key,
     query: [{"uploadId", transfer.upload_id}, {"partNumber", to_string(number)}],
     headers: [{"content-length", Integer.to_string(part_bytes(transfer, number))}]
   )
   ```
   The returned map keeps `headers: %{}`.

`presign_part` only reaches this code when `1 <= number <= part_count(transfer)`, so `part_bytes` is always between 1 and `upload_part_size`.

**Verify**:

- `mix compile --warnings-as-errors` → exit 0
- `mix format --check-formatted` → exit 0 (run `mix format` on the two files if not)
- `mix test test/phemera_web/multipart_upload_test.exs` → 0 failures

### Step 3: Record it in ADR 0004

In `docs/adr/0004-transfers-uploads-and-link-content.md`, under the heading `### \`apps/backend/lib/phemera/object_store/multipart.ex\``, add a bullet:

> - **`presign_part`**: Each part URL signs `content-length` for that part's exact size (`part_bytes/2`: `upload_part_size`, or the remainder for the last part), for the same reason single uploads sign it: the size the plan was charged for is the size R2 will store. The browser splits parts with the same formula and sets `Content-Length` itself, so the returned headers stay empty.

**Verify**: `grep -c 'part_bytes/2' docs/adr/0004-transfers-uploads-and-link-content.md` → `1`.

### Step 4: Full gate

**Verify**: from the repo root, `nub run verify` → exit 0.

## Test plan

- Updated assertion: part URLs now sign `content-length;host`.
- New test: part lengths for the 5-part fixture (4 × 16 MiB plus 1 byte).
- Extended test: first and last part lengths for a maximum-size file (9,996 parts of 524 MiB plus the remainder).
- Signature correctness itself comes from the shared `Signer`, which already produces working signed-length URLs for single uploads in production.

## Done criteria

- [ ] `grep -c '"content-length"' apps/backend/lib/phemera/object_store/multipart.ex` → `1`
- [ ] `grep -c 'def part_bytes' apps/backend/lib/phemera/object_store/multipart.ex` → `1`
- [ ] `mix test test/phemera_web/multipart_upload_test.exs` → 0 failures, with the new test present
- [ ] `nub run verify` exits 0
- [ ] `git status --short` lists only the three in-scope files
- [ ] `plans/README.md` status row for 004 updated

## STOP conditions

- The precondition or drift check fails.
- `apps/web/src/lib/upload.ts` no longer splits parts as `[index * partSize, Math.min((index + 1) * partSize, fileSize)]` (search for `multipartRanges`). If the client's part boundaries differ from `part_bytes/2`, every large upload would break. Report instead of continuing.
- Any test other than those named in Step 1 fails after Step 2.
- You feel the need to change the web client. Out of scope; report why.

## Maintenance notes

- **Deploy check, owner**: unit tests can't reach real R2. After deploying, upload one file larger than 64 MiB (for example 70 MiB) through the web app with R2 configured, and confirm it completes. A `403 SignatureDoesNotMatch` on a part PUT would mean the browser's `Content-Length` differs from the signed one. Roll back and report.
- If part sizing ever becomes variable per part, `part_bytes/2` is the single place to change, and the client's `multipartRanges` must change in lockstep.
- Related, not in this plan: a declared-small/uploaded-big abuse no longer stores extra bytes, but abandoned uploads still occupy storage until R2's one-day multipart lifecycle rule aborts them (`infra/files.ts`).
