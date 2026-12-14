# Plan 003: Short-link password unlock is rate-limited per network and per link

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Precondition**: plan 001 is done and the owner has committed the working tree. Check: `git ls-files apps/web/src/components/docs | wc -l` prints `6` or more. If it prints `0`, STOP.
>
> **Drift check (run first)**: from `apps/backend`, run `grep -nF 'def unlock_short_link(code, password, visit \\ nil) do' lib/phemera/sharing.ex` (expect one match) and `grep -n 'Throttle' lib/phemera/sharing.ex` (expect no match). Compare the excerpts below with the live code; STOP on a mismatch.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-stop-gitignore-hiding-source-and-adrs.md (and the owner's commit after it)
- **Category**: security
- **Planned at**: commit `202199fc4` plus the uncommitted working tree as of 2026-12-14

## Why this matters

A short link can require a password. Anyone can call `POST /api/v1/short_links/:code/unlock` with no login and no limit, so passwords can be guessed without bound, and short-link codes are public. Each guess also runs PBKDF2-HMAC-SHA256 with 600,000 iterations on the server (hundreds of milliseconds of CPU). A few dozen requests per second from one client can keep the BEAM schedulers busy for everyone. Sign-in already has a database-backed throttle (`Phemera.Auth.Throttle`); this plan applies it to password unlocks before the expensive check runs.

## Current state

- `apps/backend/lib/phemera_web/router.ex:105-113` — the public route, no auth pipeline:
  ```elixir
  scope "/api/v1", PhemeraWeb.Api.V1 do
    pipe_through :api

    post "/sessions", SessionController, :create
    get "/short_links/:id", ShortLinkController, :show
    post "/short_links/:id/unlock", ShortLinkController, :unlock
  ```
- `apps/backend/lib/phemera/sharing.ex:370-387` — the context function. This is the **only** caller of `LinkPassword.verify`:
  ```elixir
  @spec unlock_short_link(String.t(), term(), Audience.Visit.t() | nil) ::
          {:ok, ShortLink.t()} | {:error, :not_found | :invalid_password | :not_protected}
  def unlock_short_link(code, password, visit \\ nil) do
    case get_live_short_link(code) do
      %ShortLink{password_verifier: verifier} = link when is_binary(verifier) ->
        if LinkPassword.verify(password, verifier) do
          consume_short_link(link.code, "view", visit)
        else
          {:error, :invalid_password}
        end

      nil ->
        {:error, :not_found}

      _link ->
        {:error, :not_protected}
    end
  end
  ```
- `apps/backend/lib/phemera/sharing/link_password.ex:4` — `@iterations 600_000`.
- `apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex:79-99` — the only caller of `unlock_short_link`:
  ```elixir
  def unlock(conn, %{"id" => code} = params) do
    password = params |> Map.get("password", "") |> to_string()

    with {:ok, _link} <- live_link_here(conn, code) do
      case Sharing.unlock_short_link(code, password, visit(conn, params)) do
        {:ok, link} ->
          json(conn, %{short_link: public_json(link)})

        {:error, :not_found} ->
          ControllerHelpers.error(conn, :not_found, "not found")

        {:error, :invalid_password} ->
          ControllerHelpers.error(conn, :unauthorized, "incorrect password")

        {:error, :not_protected} ->
          ControllerHelpers.error(conn, :unprocessable_entity, "this link has no password")
      end
    else
      error -> not_found(conn, error)
    end
  end
  ```
- **The pattern to copy**: `apps/backend/lib/phemera/auth.ex:12-15` and `:401-420`:
  ```elixir
  @throttle_seconds 15 * 60
  @sign_in_attempts 10
  @network_attempts 30
  ...
  def email_sign_in(email, password, network) do
    email = normalized_email(email)

    with :ok <- Throttle.hit("password:" <> network, @network_attempts, @throttle_seconds),
         :ok <- Throttle.hit("sign_in:" <> email, @sign_in_attempts, @throttle_seconds) do
      ...
        true ->
          Throttle.reset("sign_in:" <> email)
          {:ok, Repo.get!(User, identity.user_id)}
  ```
  `Phemera.Auth.Throttle.hit(bucket, limit, seconds)` (`lib/phemera/auth/throttle.ex`) counts every call in PostgreSQL, so the count is shared across instances and survives restarts, and buckets are stored as digests. It returns `{:error, :rate_limited}` once a bucket goes past `limit` inside the window. `Throttle.reset(bucket)` forgets a bucket.
- The client's network address comes from `Phemera.Rooms.connecting_ip(conn)` (`lib/phemera/rooms.ex:10`), which reads `cf-connecting-ip` and falls back to `conn.remote_ip`. The auth controller uses it as `defp network(conn), do: Phemera.Rooms.connecting_ip(conn)` (`auth_controller.ex:557`).
- The web client (`apps/web/src/components/short-link-page.tsx:55-76`) shows `error.message` from the API's `error` field, so a 429 with a readable `error` string needs no client change.

Conventions: no prose comments in code (ADR 0001; the comment ratchet fails the build). Module attributes carry the numbers, with names that explain them. Tests use `PhemeraWeb.ConnCase`; see `test/phemera_web/short_link_password_test.exs`.

## Commands you will need

Backend commands run from `apps/backend`. Tests need PostgreSQL on `localhost:51214` (default in `config/test.exs`) or `TEST_DATABASE_URL`. With Docker: `docker run -d --rm -p 51214:5432 -e POSTGRES_PASSWORD=postgres postgres:18.6-alpine`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Target tests | `mix test test/phemera_web/short_link_password_test.exs` | 0 failures |
| Related tests | `mix test test/phemera_web/custom_domain_test.exs test/phemera/auth_password_test.exs` | 0 failures |
| Format | `mix format --check-formatted` | exit 0 |
| Compile | `mix compile --warnings-as-errors` | exit 0 |
| Full gate (repo root) | `nub run verify` | exit 0 |

## Scope

**In scope**:

- `apps/backend/lib/phemera/sharing.ex` (`unlock_short_link` and new module attributes plus an alias)
- `apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex` (`unlock/2` only)
- `apps/backend/test/phemera_web/short_link_password_test.exs` (add tests)

**Out of scope**:

- `lib/phemera/auth/throttle.ex`. Use it as it is.
- `lib/phemera/sharing/link_password.ex`. Don't lower the iteration count; it protects stored verifiers.
- The `download` action and `short_link_download_allowed?`. They check a signed token minted at unlock and run no PBKDF2.
- Any web (`apps/web`) change.

## Git workflow

- Branch: `advisor/003-throttle-link-unlock`
- One commit, e.g. `fix: rate-limit short link password attempts`
- Do not push or open a PR unless told to.

## Steps

### Step 1: Write the failing tests

Append to `apps/backend/test/phemera_web/short_link_password_test.exs`. Create the protected link the same way the first test does (`post("/api/v1/short_links", %{"url" => ..., "password" => @password})` with the bearer token). Add these two tests:

1. `"stops password guesses from one network after ten attempts"`: create a protected link, then send 10 wrong passwords (each → 401). The 11th request with the **correct** password → 429, and `json_response(conn, 429)["error"] == "Too many attempts. Wait a few minutes and try again."`. The link's `view_count` stays 0.
2. `"a correct password clears the network's failed attempts"`: create a protected link, send 9 wrong passwords (401 each), then the correct one (200), then 9 more wrong ones (401 each), then the correct one again → 200.

Use a fresh `conn` (from the test context) for each request, as the existing tests do. In `ConnCase` all requests come from `127.0.0.1`, which makes them one "network".

**Verify**: `mix test test/phemera_web/short_link_password_test.exs` → the two new tests fail (the 11th request returns 200, not 429), and all pre-existing tests in the file pass.

### Step 2: Throttle inside `Sharing.unlock_short_link`

In `apps/backend/lib/phemera/sharing.ex`:

1. Add `alias Phemera.Auth.Throttle` to the alias list (alphabetical: between `alias Phemera.Audience` and `alias Phemera.CustomDomains`).
2. Add module attributes near the top of the module:
   ```elixir
   @unlock_window_seconds 15 * 60
   @unlock_attempts_per_network 10
   @unlock_attempts_per_link 50
   ```
3. Change the function to take the caller's network, and throttle only when the link actually has a password, **before** `LinkPassword.verify`:
   ```elixir
   @spec unlock_short_link(String.t(), term(), String.t(), Audience.Visit.t() | nil) ::
           {:ok, ShortLink.t()}
           | {:error, :not_found | :invalid_password | :not_protected | :rate_limited}
   def unlock_short_link(code, password, network, visit \\ nil) do
     case get_live_short_link(code) do
       %ShortLink{password_verifier: verifier} = link when is_binary(verifier) ->
         with :ok <- Throttle.hit("unlock:" <> network, @unlock_attempts_per_network, @unlock_window_seconds),
              :ok <- Throttle.hit("unlock_link:" <> link.code, @unlock_attempts_per_link, @unlock_window_seconds) do
           if LinkPassword.verify(password, verifier) do
             Throttle.reset("unlock:" <> network)
             consume_short_link(link.code, "view", visit)
           else
             {:error, :invalid_password}
           end
         end

       nil ->
         {:error, :not_found}

       _link ->
         {:error, :not_protected}
     end
   end
   ```
   Why two buckets: the per-network bucket stops one client; the per-link bucket caps a distributed guess against one link. Only the network bucket is reset on success, so a correct password from one place doesn't hand another attacker a fresh allowance on that link.

**Verify**: `mix compile --warnings-as-errors` → fails **only** because the controller still calls the old arity. That's expected; Step 3 fixes it. If it fails for any other reason, fix that first.

### Step 3: Pass the network and map the new error in the controller

In `short_link_controller.ex`, `unlock/2`:

- Call `Sharing.unlock_short_link(code, password, Phemera.Rooms.connecting_ip(conn), visit(conn, params))`.
- Add a clause:
  ```elixir
  {:error, :rate_limited} ->
    ControllerHelpers.error(
      conn,
      :too_many_requests,
      "Too many attempts. Wait a few minutes and try again."
    )
  ```

**Verify**:

- `mix compile --warnings-as-errors` → exit 0
- `mix format --check-formatted` → exit 0 (run `mix format` on the two changed lib files plus the test if not)
- `mix test test/phemera_web/short_link_password_test.exs` → 0 failures, including the 2 new tests

### Step 4: Related suites

**Verify**: `mix test test/phemera_web/custom_domain_test.exs test/phemera/auth_password_test.exs` → 0 failures. (`custom_domain_test.exs:228` unlocks a link through a team domain.)

### Step 5: Full gate

**Verify**: from the repo root, `nub run verify` → exit 0.

## Test plan

- Two new tests in `test/phemera_web/short_link_password_test.exs` (Step 1): the network bucket trips at the 11th attempt, and success resets it.
- The per-link bucket (50) isn't tested at the HTTP level, because it would need 51 requests from 6+ networks. The Throttle module's own windowing is already covered by `test/phemera/auth_password_test.exs` ("a throttle bucket fills, then starts over when its window ends").
- Existing tests in the file must keep passing unchanged. They make at most two wrong attempts each.

## Done criteria

- [ ] `grep -c 'Throttle.hit("unlock:' apps/backend/lib/phemera/sharing.ex` → `1`
- [ ] `grep -c 'Throttle.hit("unlock_link:' apps/backend/lib/phemera/sharing.ex` → `1`
- [ ] `grep -c ':too_many_requests' apps/backend/lib/phemera_web/controllers/api/v1/short_link_controller.ex` → `1`
- [ ] `mix test test/phemera_web/short_link_password_test.exs` → 0 failures with the 2 new tests present
- [ ] `nub run verify` exits 0
- [ ] `git status --short` lists only the three in-scope files
- [ ] `plans/README.md` status row for 003 updated

## STOP conditions

- The precondition or drift check fails.
- `grep -rn "unlock_short_link" apps/backend/lib apps/backend/test` finds a caller other than the controller and `sharing.ex` itself. Report it; don't guess the network value for it.
- Existing tests in `short_link_password_test.exs` start failing with 429. That means some test makes more attempts than expected; report which one rather than raising the limits.
- `nub run verify` fails outside the backend.

## Maintenance notes

- The limits (10 per network, 50 per link, 15 minutes) match the scale of the sign-in throttle. If real users behind one NAT (offices, schools) hit them, raise `@unlock_attempts_per_network`; don't remove the bucket.
- The per-link bucket means an attacker can lock a link's legitimate recipients out for 15 minutes by burning its 50 attempts. Sign-in has the same trade-off. If that becomes a problem, the fix is a per-network-per-link bucket, not removing the cap.
- `Throttle.prune/0` (called from `Retention`) already cleans up expired buckets; nothing new is needed.
- A reviewer should check that throttling happens **before** `LinkPassword.verify`. Throttling after it would not prevent the CPU cost.
