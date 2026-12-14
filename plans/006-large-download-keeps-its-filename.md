# Plan 006: Large password-free Secrets are saved under their real filename, and reading their metadata no longer counts as a download

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Precondition**: plan 001 is done and the owner has committed the working tree. Check: `git ls-files apps/web/src/components/docs | wc -l` prints `6` or more. If it prints `0`, STOP.
>
> **Drift check (run first)**, from the repo root:
>
> - `grep -n 'const filename = info?.filename ?? "Shared file";' apps/web/src/components/large-secret-content.tsx` → one match
> - `grep -n 'case Sharing.consume_short_link(code, "download") do' apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex` → one match
> - `grep -n 'def read_prefix' apps/backend/lib/phemera/object_store.ex` → no match
> - the worker's metadata range is unchanged; this prints `1`:
>   ```sh
>   grep -cF 'Range: `bytes=0-${secretPrefixBytes + maxSecretMetadataBytes + secretRecordOverhead - 1}`' apps/web/src/lib/secret-stream.worker.ts
>   ```
>
> Any other result: compare the "Current state" excerpts with the live code and STOP on a mismatch.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (changes what counts as a download on public short links)
- **Depends on**: plans/001-stop-gitignore-hiding-source-and-adrs.md (and the owner's commit after it). Independent of 002–005. Plan 003 also edits `short_link_controller.ex`, but a different action (`unlock`); if both are in flight, rebase rather than merge by hand.
- **Category**: bug
- **Planned at**: commit `202199fc4` plus the uncommitted working tree as of 2026-12-14

## Why this matters

Files over 100 MiB are "large Secrets": they are streamed, decrypted in a web worker, and written straight to disk through the browser's save-file picker. The real filename is encrypted inside the file's first few kilobytes, so the page only learns it after a small metadata read. For new shares (encryption version 3, no password) the page never does that read before the user clicks **Download**. The picker therefore always suggests **"Shared file"** with no extension, and every recipient has to rename the file by hand without knowing its original name.

The obvious fix, doing the metadata read when the page loads, is unsafe today. On public short links, every request to the download URL counts as a download (`ShortLinkController.download` always calls `Sharing.consume_short_link(code, "download")`). That includes the 4 KB metadata read. Reading on page load would therefore spend a download every time someone merely _views_ the page, and could exhaust a link's download limit before anyone downloads anything. For the same reason, the legacy password flow already spends two downloads (metadata, then save) per short-link file.

This plan does two things:

1. **Backend**: a request to a short link's download URL whose `Range` header is a small range starting at byte 0 (`bytes=0-N` with N < 8192) is answered with those bytes directly, as `206 Partial Content`. It isn't counted, recorded or redirected. Every other request behaves exactly as today: counted, then redirected to the full file.
2. **Web**: for large Secrets that need no password, the page performs the metadata read as soon as it mounts. The filename and size are shown, and the **Download** button opens the picker with the real filename.

## Current state

### How the metadata read works today (web)

- `apps/web/src/lib/secret-stream.worker.ts:88-96`: the worker sends a small `Range` request when it has no file handle (metadata only), and no `Range` when it is saving:
  ```ts
  const response = await fetch(task.url, {
    signal,
    cache: "no-store",
    headers: task.handle
      ? undefined
      : {
          Range: `bytes=0-${secretPrefixBytes + maxSecretMetadataBytes + secretRecordOverhead - 1}`,
        },
  });
  ```
  With `secretPrefixBytes = 36` (`lib/secret-stream-format.ts:6`), `maxSecretMetadataBytes = 4096` (`lib/secret-format.ts:2`) and `secretRecordOverhead = 17` (`lib/secret-stream-format.ts:5`), that is `Range: bytes=0-4148`, i.e. 4,149 bytes. The worker only checks `response.ok`, so a `206` from the API itself works just like a `206` from R2 after a redirect. **This plan does not change the worker or the request.** The browser already sends this exact request today, so CORS behaviour is unchanged.
- `apps/web/src/components/large-secret-content.tsx` — the component.
  - Line 39: `const needsPassword = secret.version !== 3 || secret.password;`
  - Lines 46–49: refs `operation`, `unlockedPassword`, `downloadUrl`; `const supported = supportsSecretSave();`
  - Lines 51–59: an unmount cleanup effect that aborts `operation.current`.
  - Lines 61–153: `const process = useCallback(async (save: boolean) => { ... }, [item, supported, info, secret, masterKey, password]);`
    - `process(false)` is the metadata-only read. It calls `openTask` with no file handle, then `setInfo(result.info)`, which holds `filename`, `byteSize` and `prefix`.
    - `process(true)` saves. It computes `const filename = info?.filename ?? "Shared file";` (line 72) and calls `pickSecretDestination(filename)` (lines 75–77), which opens the picker.
  - Rendering: when `info` is set, it shows the filename, the size and a **Download** button (`process(true)`). When `info` is null and `needsPassword` is false, it shows only a **Download** button (lines ~244–252) that calls `process(true)` directly, so the picker opens with "Shared file". That is the bug.
- ADR 0004 (`docs/adr/0004-transfers-uploads-and-link-content.md:38-40`):

  > ### `apps/web/src/components/large-secret-content.tsx`
  >
  > - **`handle`**: The picker must run in the click handler, before other asynchronous work.

  This plan keeps that rule: the picker still opens in the click handler. Only the metadata read moves earlier, to page load.

- **The exemplar for the client change**: `apps/web/src/components/secret-content.tsx:269-274` starts an automatic read once on mount, guarded by a ref:
  ```tsx
  useEffect(() => {
    if (!needsPassword && item.kind !== "file" && !attempted.current) {
      attempted.current = true;
      void unlock();
    }
  }, [item.kind, needsPassword, unlock]);
  ```
  The app does not use React `StrictMode` (`grep -rn StrictMode apps/web/src` finds nothing), so a once-only ref guard is safe.

### Where downloads are counted (backend)

- Short-link payloads give large files the download URL `/api/v1/short_links/<CODE>/download`, plus `?token=...` when the link is password protected (`apps/backend/lib/phemera/sharing.ex`, `short_link_json/2`, around lines 633–645).
- `apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex:101-118`:
  ```elixir
  def download(conn, %{"id" => code} = params) do
    case live_link_here(conn, code) do
      {:ok, link} ->
        if Sharing.short_link_download_allowed?(link, Map.get(params, "token")) do
          case Sharing.consume_short_link(code, "download") do
            {:ok, %{transfer: %{r2_key: key, filename: filename}}} ->
              redirect_to_object(conn, Phemera.ObjectStore.presign_get(key, filename: filename))

            _missing ->
              ControllerHelpers.error(conn, :not_found, "not found")
          end
        else
          ControllerHelpers.error(conn, :unauthorized, "password required")
        end

      error ->
        not_found(conn, error)
    end
  end
  ```
  `live_link_here/2` (same file, around line 120) loads the link with `Sharing.get_live_short_link/1` (which preloads `:transfer`, and returns nil for expired links and hidden transfers) and checks the custom-domain origin.
- `Sharing.consume_short_link/3` (`sharing.ex`, around line 292) locks the link and transfer, increments the transfer's `download_count`, records a `LinkEvent` of kind `"download"`, notifies devices and tracks usage. None of that may happen for a metadata read.
- `Sharing.downloadable?/1` is private (`sharing.ex`, around line 783):
  ```elixir
  defp downloadable?(transfer) do
    live_transfer?(transfer) and transfer.kind == "file" and
      transfer.status in ["uploaded", "delivered"] and
      is_binary(transfer.r2_key) and transfer.r2_key != ""
  end
  ```
- Device-to-device transfers (`/api/v1/transfers/:id/download`) already count only when the client sends `save=1`. They are **out of scope**: the metadata read there is already free.

### Object storage (backend)

- `apps/backend/lib/phemera/object_store.ex` decides between R2 and local disk with `r2_config/0` (`{:ok, config}` or `:local`). The exemplar for a server-side read is `get/2` (around lines 122–153):
  ```elixir
  @doc "Reads a small object back on the server, refusing anything over `max_bytes`."
  @spec get(String.t(), pos_integer()) :: {:ok, binary()} | {:error, term()}
  def get(key, max_bytes) do
    case r2_config() do
      {:ok, _config} ->
        url = presign_get(key)

        case :httpc.request(
               :get,
               {String.to_charlist(url), []},
               [connect_timeout: 5_000, timeout: 60_000],
               body_format: :binary
             ) do
          {:ok, {{_version, 200, _reason}, _headers, body}} when byte_size(body) <= max_bytes ->
            {:ok, body}
          ...
      :local ->
        with {:ok, path} <- local_path(key),
             {:ok, %File.Stat{size: size}} <- File.stat(path) do
          if size <= max_bytes, do: File.read(path), else: {:error, :too_large}
        end
    end
  end
  ```
  Local keys must start with `transfers/` or `link-designs/` (`@local_prefixes`). Local files live under `Application.get_env(:phemera, :storage_path, Path.expand("tmp/storage"))`.

### Conventions

- **No prose comments** in code (ADR 0001); the comment ratchet fails the build. Elixir `@doc` and `@moduledoc` are allowed and `object_store.ex` uses `@doc` on public functions, so do the same.
- Backend tests: `PhemeraWeb.ConnCase`; see `apps/backend/test/phemera_web/short_link_download_controller_test.exs`. A fake-R2 test server pattern (Bandit plus Agent) is in `apps/backend/test/phemera_web/multipart_upload_test.exs:1-62`.

## Commands you will need

Backend commands run from `apps/backend`. Tests need PostgreSQL on `localhost:51214` (default in `config/test.exs`) or `TEST_DATABASE_URL`. With Docker: `docker run -d --rm -p 51214:5432 -e POSTGRES_PASSWORD=postgres postgres:18.6-alpine`. Web and root commands run from the repo root with `nub` (never npm, npx, pnpm, yarn or node).

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Backend download tests | `mix test test/phemera_web/short_link_download_controller_test.exs` | 0 failures |
| Backend object-store test | `mix test test/phemera/object_store/read_prefix_test.exs` | 0 failures |
| Backend format / compile | `mix format --check-formatted && mix compile --warnings-as-errors` | exit 0 |
| Web typecheck | `nub run --filter web typecheck` if plan 005 has landed; otherwise `cd apps/web && nubx tsc -p tsconfig.json` | exit 0 |
| Lint + comments | `nub run check` | exit 0 |
| Web unit tests | `nub run --filter web test` | 0 failures |
| Full gate | `nub run verify` | exit 0 |

## Scope

**In scope**:

- `apps/backend/lib/phemera/object_store.ex`: add `read_prefix/2`
- `apps/backend/lib/phemera/sharing.ex`: add public `short_link_file/1`
- `apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex`: `download/2` and new private helpers only
- `apps/backend/test/phemera/object_store/read_prefix_test.exs` (create)
- `apps/backend/test/phemera_web/short_link_download_controller_test.exs` (add tests)
- `apps/web/src/components/large-secret-content.tsx`: one ref and one effect
- `docs/adr/0004-transfers-uploads-and-link-content.md`: two bullets

**Out of scope** (do not touch, even though they look related):

- `apps/web/src/lib/secret-stream.worker.ts` and the `Range` value it sends. The backend threshold (8192) is deliberately larger than today's 4,149 bytes.
- `TransferController.download` and `Sharing.download_transfer`. Device transfers already read metadata for free; whether they should count without `save=1` is a separate open question.
- `infra/cors.ts`, `apps/backend/lib/phemera_web/cors.ex`. The request is unchanged, so no CORS change is needed.
- `consume_short_link/3` and the counting rules for everything that isn't a small `bytes=0-N` range.
- `apps/web/src/components/secret-content.tsx` (small files use a different path).

## Git workflow

- Branch: `advisor/006-large-download-filename`
- Two commits: (1) `fix: serve link metadata reads without counting a download` (backend plus its tests plus the ADR bullet for the controller); (2) `fix: show large secret filename before download` (web plus the ADR bullet for the component).
- Do not push or open a PR unless told to.

## Steps

### Step 1: `ObjectStore.read_prefix/2`, test first

Create `apps/backend/test/phemera/object_store/read_prefix_test.exs`:

```elixir
defmodule Phemera.ObjectStore.ReadPrefixTest.R2 do
  import Plug.Conn

  def init(agent), do: agent

  def call(conn, agent) do
    Agent.update(agent, &[get_req_header(conn, "range") | &1])
    send_resp(conn, 206, String.duplicate("c", 4149))
  end
end

defmodule Phemera.ObjectStore.ReadPrefixTest do
  use ExUnit.Case, async: false

  alias Phemera.ObjectStore

  setup do
    original = Application.get_env(:phemera, :r2)
    on_exit(fn -> Application.put_env(:phemera, :r2, original) end)
    :ok
  end

  test "reads only the first bytes of a local object" do
    Application.put_env(:phemera, :r2, %{})
    key = "transfers/read-prefix/#{Ecto.UUID.generate()}/secret.anyshare"
    root = Application.get_env(:phemera, :storage_path, Path.expand("tmp/storage"))
    path = Path.join(root, key)
    File.mkdir_p!(Path.dirname(path))
    File.write!(path, String.duplicate("a", 100) <> String.duplicate("b", 100))
    on_exit(fn -> File.rm(path) end)

    assert ObjectStore.read_prefix(key, 100) == {:ok, String.duplicate("a", 100)}
    assert ObjectStore.read_prefix(key, 1_000) == {:ok, String.duplicate("a", 100) <> String.duplicate("b", 100)}
    assert ObjectStore.read_prefix("transfers/read-prefix/missing/file", 100) == {:error, :not_found}
  end

  test "asks R2 for exactly the requested range" do
    agent = start_supervised!({Agent, fn -> [] end})
    server = start_supervised!({Bandit, plug: {__MODULE__.R2, agent}, port: 0, ip: {127, 0, 0, 1}})
    {:ok, {_ip, port}} = ThousandIsland.listener_info(server)

    Application.put_env(:phemera, :r2, %{
      access_key_id: "access",
      secret_access_key: "secret",
      bucket: "test-files",
      endpoint: "http://127.0.0.1:#{port}",
      region: "auto"
    })

    assert {:ok, data} = ObjectStore.read_prefix("transfers/x/secret.anyshare", 4149)
    assert byte_size(data) == 4149
    assert Agent.get(agent, & &1) == [["bytes=0-4148"]]
  end
end
```

Check the `Application.put_env(:phemera, :r2, ...)` map shape against `multipart_upload_test.exs` lines 51–60. If that file uses different keys, copy its keys.

**Verify**: `mix test test/phemera/object_store/read_prefix_test.exs` → both tests fail with `UndefinedFunctionError` for `ObjectStore.read_prefix/2`.

Now add to `apps/backend/lib/phemera/object_store.ex`, directly after `get/2`:

```elixir
@doc "Reads the first `bytes` bytes of a stored object, such as an encrypted file's metadata."
@spec read_prefix(String.t(), pos_integer()) :: {:ok, binary()} | {:error, term()}
def read_prefix(key, bytes) when is_integer(bytes) and bytes > 0 do
  case r2_config() do
    {:ok, _config} -> read_remote_prefix(key, bytes)
    :local -> read_local_prefix(key, bytes)
  end
end
```

with two private helpers placed next to the other private functions:

```elixir
defp read_remote_prefix(key, bytes) do
  request =
    {String.to_charlist(presign_get(key)),
     [{~c"range", String.to_charlist("bytes=0-#{bytes - 1}")}]}

  case :httpc.request(:get, request, [connect_timeout: 5_000, timeout: 15_000],
         body_format: :binary
       ) do
    {:ok, {{_version, status, _reason}, _headers, body}} when status in [200, 206] ->
      {:ok, binary_part(body, 0, min(byte_size(body), bytes))}

    {:ok, {{_version, 404, _reason}, _headers, _body}} ->
      {:error, :not_found}

    {:ok, {{_version, status, _reason}, _headers, _body}} ->
      {:error, {:status, status}}

    {:error, reason} ->
      {:error, reason}
  end
end

defp read_local_prefix(key, bytes) do
  with {:ok, path} <- local_path(key),
       {:ok, file} <- File.open(path, [:read, :binary]) do
    try do
      case IO.binread(file, bytes) do
        data when is_binary(data) -> {:ok, data}
        :eof -> {:ok, ""}
        {:error, reason} -> {:error, reason}
      end
    after
      File.close(file)
    end
  else
    {:error, :enoent} -> {:error, :not_found}
    error -> error
  end
end
```

`200` is accepted because a server may ignore `Range` and send the whole object; `binary_part` trims it. For a 5 GiB file that would be wasteful, but R2 honours `Range`, and the test pins that the header is sent.

**Verify**:

- `mix compile --warnings-as-errors` → exit 0
- `mix test test/phemera/object_store/read_prefix_test.exs` → 2 tests, 0 failures

### Step 2: `Sharing.short_link_file/1`

In `apps/backend/lib/phemera/sharing.ex`, next to `short_link_download_allowed?/2`, add:

```elixir
@doc "The stored file behind a live link, without counting a download."
@spec short_link_file(ShortLink.t()) :: {:ok, Transfer.t()} | {:error, :not_found}
def short_link_file(%ShortLink{transfer: %Transfer{} = transfer}) do
  if downloadable?(transfer), do: {:ok, transfer}, else: {:error, :not_found}
end

def short_link_file(_link), do: {:error, :not_found}
```

**Verify**: `mix compile --warnings-as-errors` → exit 0.

### Step 3: Controller tests (failing first)

In `apps/backend/test/phemera_web/short_link_download_controller_test.exs`, add aliases `Phemera.Sharing.Transfer` and `Phemera.Sharing.LinkPassword`, and a private helper that makes a stored 10,000-byte file with a link:

```elixir
defp stored_file_link(device) do
  key = "transfers/metadata/#{Ecto.UUID.generate()}/secret.anyshare"
  root = Application.get_env(:phemera, :storage_path, Path.expand("tmp/storage"))
  path = Path.join(root, key)
  File.mkdir_p!(Path.dirname(path))
  File.write!(path, :binary.copy(<<7>>, 10_000))
  on_exit(fn -> File.rm(path) end)

  transfer =
    Repo.insert!(%Transfer{
      id: Ecto.UUID.generate(),
      sender_id: device.id,
      kind: "file",
      filename: "secret.anyshare",
      byte_size: 10_000,
      content_type: "application/octet-stream",
      status: "uploaded",
      r2_key: key,
      created_at: NaiveDateTime.utc_now(),
      expires_at: NaiveDateTime.add(NaiveDateTime.utc_now(), 21_600)
    })

  {:ok, link} = Sharing.mint_short_link(device, transfer)
  {link, transfer}
end
```

(`on_exit` can be called from a helper that runs inside a test process.)

Add these tests:

1. `"a small range from the start reads metadata without counting a download"`: `{link, transfer} = stored_file_link(device)`; `conn |> put_req_header("range", "bytes=0-4148") |> get("/api/v1/short_links/#{link.code}/download")`. Assert: `conn.status == 206`; `byte_size(conn.resp_body) == 4149`; `get_resp_header(conn, "content-range") == ["bytes 0-4148/10000"]`; `Repo.get!(ShortLink, link.code).download_count == 0` and `.view_count == 0`; `Repo.get!(Transfer, transfer.id).download_count == 0`; no `LinkEvent` rows for `link.code`.
2. `"a range past the metadata window is a counted download"`: same, with `"bytes=0-8192"` → `redirected_to(conn)` succeeds and the link's `download_count == 1`.
3. `"a range that does not start at zero is a counted download"`: `"bytes=100-200"` → redirect, `download_count == 1`.
4. `"a metadata read of a password-protected link still needs its token"`: `{link, _transfer} = stored_file_link(device)`, then `Repo.update!(Ecto.Changeset.change(link, password_verifier: LinkPassword.hash("four random words here")))`; request with `"bytes=0-4148"` and **no** token → `json_response(conn, 401) == %{"error" => "password required"}`, and the link's `download_count == 0`.

Use the `device` from the existing `setup` (it returns `%{token:, device:, link:}`).

**Verify**: `mix test test/phemera_web/short_link_download_controller_test.exs` → test 1 fails (it gets a 302 redirect today); tests 2, 3 and 4 pass already; the 4 pre-existing tests pass.

### Step 4: Serve metadata reads in `ShortLinkController.download/2`

In `short_link_controller.ex`:

1. Add `alias Phemera.ObjectStore` (alphabetical with the other aliases) and a module attribute: `@metadata_range_bytes 8192`.
2. Replace `download/2` with:
   ```elixir
   def download(conn, %{"id" => code} = params) do
     case live_link_here(conn, code) do
       {:ok, link} ->
         allowed = Sharing.short_link_download_allowed?(link, Map.get(params, "token"))

         case {allowed, metadata_range(conn)} do
           {false, _range} -> ControllerHelpers.error(conn, :unauthorized, "password required")
           {true, nil} -> counted_download(conn, code)
           {true, bytes} -> send_metadata(conn, link, bytes)
         end

       error ->
         not_found(conn, error)
     end
   end
   ```
3. Add private helpers (near `redirect_to_object/2`):
   ```elixir
   defp counted_download(conn, code) do
     case Sharing.consume_short_link(code, "download") do
       {:ok, %{transfer: %{r2_key: key, filename: filename}}} ->
         redirect_to_object(conn, ObjectStore.presign_get(key, filename: filename))

       _missing ->
         ControllerHelpers.error(conn, :not_found, "not found")
     end
   end

   defp metadata_range(conn) do
     with ["bytes=0-" <> last] <- get_req_header(conn, "range"),
          {last, ""} when last >= 0 and last < @metadata_range_bytes <- Integer.parse(last) do
       last + 1
     else
       _other -> nil
     end
   end

   defp send_metadata(conn, link, bytes) do
     with {:ok, transfer} <- Sharing.short_link_file(link),
          {:ok, data} when byte_size(data) > 0 <- ObjectStore.read_prefix(transfer.r2_key, bytes) do
       conn
       |> put_resp_content_type("application/octet-stream", nil)
       |> put_resp_header("cache-control", "no-store")
       |> put_resp_header("content-range", "bytes 0-#{byte_size(data) - 1}/#{transfer.byte_size}")
       |> send_resp(206, data)
     else
       _missing -> ControllerHelpers.error(conn, :not_found, "not found")
     end
   end
   ```
   `counted_download/2` must behave **exactly** like the old inner block. It is a move, not a rewrite. If the file already used the full module name `Phemera.ObjectStore.presign_get` elsewhere, leave those other calls as they are.

**Verify**:

- `mix compile --warnings-as-errors` → exit 0
- `mix format --check-formatted` → exit 0 (run `mix format` on the changed files if not)
- `mix test test/phemera_web/short_link_download_controller_test.exs` → 0 failures (8 tests)
- `mix test test/phemera_web/short_link_password_test.exs test/phemera_web/custom_domain_test.exs test/phemera_web/expiration_test.exs` → 0 failures

### Step 5: Read metadata on mount in `large-secret-content.tsx`

In `apps/web/src/components/large-secret-content.tsx`:

1. Next to the other refs (around line 46), add: `const metadataRequested = useRef(false);`
2. Directly **after** the `process` `useCallback` (it ends around line 153 with `[item, supported, info, secret, masterKey, password]`) and **before** `return (`, add:
   ```tsx
   useEffect(() => {
     if (
       !needsPassword &&
       supported &&
       masterKey &&
       !metadataRequested.current
     ) {
       metadataRequested.current = true;
       void process(false);
     }
   }, [masterKey, needsPassword, process, supported]);
   ```

What this does: for password-free Secrets in a browser that can save large files, the page reads the metadata once on mount. `process(false)` then sets `info`, and the existing rendering switches to the block that shows `info.filename`, the size and a **Download** button. That button calls `process(true)`, which now passes the real filename to the picker, still inside the click handler as ADR 0004 requires. If the read fails, the existing failure message shows and the fallback **Download** button (`process(true)` with "Shared file") still works. Do not change `process` itself.

**Verify**:

- Web typecheck (see table) → exit 0
- `nub run check` → exit 0. If oxlint reports a hooks rule on the new effect, compare it with the exemplar `secret-content.tsx:269-274`, which uses the same shape. If the exemplar passes and yours doesn't, STOP and report the rule name.
- `nub run --filter web test` → 0 failures
- `grep -c 'metadataRequested' apps/web/src/components/large-secret-content.tsx` → `3`

### Step 6: Record the decisions in ADR 0004

In `docs/adr/0004-transfers-uploads-and-link-content.md`:

1. Under `### \`apps/web/src/components/large-secret-content.tsx\``, add:
   > - **`metadataRequested`**: Password-free Secrets read their metadata on mount, so the picker opens with the real filename. The read is free on links (see `short_link_controller.ex`) and on device transfers (they count only with `save=1`).
2. Add a new heading at the end of the backend section (after the `local_blob_controller.ex` section):
   > ### `apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex`
   >
   > - **`metadata_range`**: A `Range: bytes=0-N` request with N below 8192 is a metadata read: the API returns those bytes itself (206) and counts nothing. Any other request is a counted download redirected to R2. The window holds the browser's 4,149-byte metadata read with room to grow, and is too small to download a file through.

**Verify**: `grep -c 'metadataRequested\|metadata_range' docs/adr/0004-transfers-uploads-and-link-content.md` → `2`.

### Step 7: Full gate

**Verify**: from the repo root, `nub run verify` → exit 0.

## Test plan

- `test/phemera/object_store/read_prefix_test.exs` (new): local prefix read, local read past the end, missing local file, and the R2 request carrying exactly `bytes=0-4148`. Fake-R2 pattern from `multipart_upload_test.exs`.
- `test/phemera_web/short_link_download_controller_test.exs` (extended): a metadata range is served with 206 and counts nothing; a range past the window counts; a range not starting at 0 counts; password-protected links still need their token.
- Client: there is no component-test harness for the stream worker and file picker. The change is one guarded effect copied from an existing pattern; typecheck, lint and the owner's manual check below cover it.

## Done criteria

- [ ] `mix test test/phemera/object_store/read_prefix_test.exs test/phemera_web/short_link_download_controller_test.exs` → 0 failures, 2 + 8 tests
- [ ] `grep -c 'def read_prefix' apps/backend/lib/phemera/object_store.ex` → `1`
- [ ] `grep -c 'def short_link_file' apps/backend/lib/phemera/sharing.ex` → `1`
- [ ] `grep -c '@metadata_range_bytes 8192' apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex` → `1`
- [ ] `grep -c 'metadataRequested' apps/web/src/components/large-secret-content.tsx` → `3`
- [ ] `nub run verify` exits 0
- [ ] `git status --short` lists only the 7 in-scope files
- [ ] `plans/README.md` status row for 006 updated

## STOP conditions

- The precondition or drift check fails.
- The worker's `Range` value is no longer `bytes=0-<something under 8192>`. The backend window would then not match the client; report the new value.
- In Step 3, test 2, 3 or 4 fails **before** your controller change. The existing counting rules differ from what this plan assumes; report.
- Any pre-existing test in `short_link_download_controller_test.exs`, `short_link_password_test.exs` or `expiration_test.exs` fails after Step 4.
- `counted_download/2` can't be a pure move of the old block (for example, the old block has changed). Report rather than merging behaviours.
- You find you need to change `secret-stream.worker.ts`, CORS, or `TransferController`.

## Maintenance notes

- **Owner check after deploy** (needs R2 and a real browser; Chrome or Edge, since large Secrets need the file-save API):
  1. Create a link for a file just over 100 MiB.
  2. Open the link in another browser profile. The filename and size should appear without clicking, and **Download** should open the picker with the original filename.
  3. In the dashboard, the link's download count should still be 0 after the page view, and 1 after saving. If step 2 shows the fallback button and no filename, check whether the edge Worker (`infra/Api.ts`) still forwards the `Range` header to Phoenix. If it doesn't, the API never sees the range and treats the read as a counted download.
- The 8 KiB window is the only thing standing between "free metadata read" and "free download". Keep it small, and keep requiring the range to start at byte 0. A future change to the encrypted file format that puts metadata further into the file must revisit this.
- The legacy password flow (v1/v2 Secrets and older items) also uses `process(false)` and now stops spending a download on its metadata read.
- Not addressed: device transfers count only when the client sends `save=1`, which a modified client can skip. That is a separate finding in `plans/README.md`.
