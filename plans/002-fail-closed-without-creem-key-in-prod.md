# Plan 002: Production refuses to boot without `CREEM_API_KEY`, so billing can't silently grant free plans

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Precondition**: plan 001 is done and the owner has committed the working tree. Check: `git ls-files apps/web/src/components/docs | wc -l` prints `6` or more. If it prints `0`, STOP: the code this plan describes isn't committed yet.
>
> **Drift check (run first)**: from `apps/backend`, run `grep -n 'def local?, do: not present?(config()\[:api_key\])' lib/phemera/billing/creem.ex` (expect one match), `grep -n 'if config_env() == :prod and not alchemy_dev? do' config/runtime.exs` (expect one match), and `grep -n 'CREEM_API_KEY is required' config/runtime.exs` (expect no match). Any other result: compare with "Current state" below and STOP on a mismatch.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-stop-gitignore-hiding-source-and-adrs.md (and the owner's commit after it)
- **Category**: security
- **Planned at**: commit `202199fc4` plus the uncommitted working tree as of 2026-12-14

## Why this matters

Billing has a "local mode" meant for development and tests: with no Creem API key, checkout writes an `active` subscription and grants the plan at once, without charging anyone. The switch is just "is `CREEM_API_KEY` empty?". If production ever starts without that key (a lost secret, a misconfigured deploy), every signed-in user can give themselves Pro, Team or Multi Team for free, and nothing flags it. The same config file already refuses to boot production without its R2 storage keys. This plan applies the same guard to the Creem key, so a misconfiguration stops the deploy instead of opening the paywall.

## Current state

- `apps/backend/lib/phemera/billing/creem.ex:12-21` — the moduledoc states the intent ("Without an API key (dev and tests) billing runs in local mode") and the switch:
  ```elixir
  @spec local?() :: boolean()
  def local?, do: not present?(config()[:api_key])
  ```
- `apps/backend/lib/phemera/billing.ex:297-310` — what local mode does on checkout:
  ```elixir
  defp start(user, plan, interval) do
    if Creem.local?() do
      upsert(user, %{
        creem_subscription_id: nil,
        status: "active",
        plan: plan,
        ...
      })

      grant(user, plan)
      {:ok, return_url("success")}
  ```
- `apps/backend/config/runtime.exs:61-69` — the existing production guard for R2, which this plan copies:
  ```elixir
  alchemy_dev? = System.get_env("ALCHEMY_DEV") in ~w(true 1)

  if config_env() == :prod and not alchemy_dev? do
    for key <- [:access_key_id, :secret_access_key, :bucket, :endpoint] do
      unless is_binary(r2[key]) and r2[key] != "" do
        raise "R2_#{key |> Atom.to_string() |> String.upcase()} is required in production"
      end
    end
  end
  ```
- `apps/backend/config/runtime.exs:85-97` — the Creem config:
  ```elixir
  creem:
    if(config_env() == :test,
      do: %{},
      else: %{
        api_key: unwrap_redacted.(System.get_env("CREEM_API_KEY")),
        api_url: System.get_env("CREEM_API_URL"),
        ...
  ```
- **Why `alchemy_dev?` matters**: `alchemy dev` runs the backend as a `MIX_ENV=prod` release inside a container, with `ALCHEMY_DEV=true` and `CREEM_API_KEY=""` (see `infra/ElixirBackend.ts`: `CREEM_API_KEY: dev ? "" : yield* CreemApiKey`). Local mode there is intended and documented (`docs/billing.md:57`). The new guard must therefore skip `alchemy_dev?`, exactly like the R2 guard.
- `BILLING_SECRET` needs no guard: `PhemeraWeb.Internal.BillingController.authorized?/1` already rejects every request when it is unset, so it fails closed.
- The decision is recorded in `docs/adr/0010-billing-with-creem.md:80`: "**`creem:`**: Creem billing. Without an API key (and always in tests) checkout grants plans locally. ..." ADR 0001 requires ADRs to be updated together with the code they describe.
- **An existing test already reads production config, and this plan would break it unless you update it**: `apps/backend/test/phemera/object_store/runtime_config_test.exs` (`Phemera.ObjectStore.RuntimeConfigTest`, `async: false`). Its `setup` puts the R2 variables plus `DATABASE_URL` and `SECRET_KEY_BASE` into the OS environment, removes `ALCHEMY_DEV`, and restores everything in `on_exit`:
  ```elixir
  setup do
    env =
      Map.merge(@r2_env, %{
        "DATABASE_URL" => "postgresql://postgres:postgres@localhost/phemera_test",
        "SECRET_KEY_BASE" => String.duplicate("a", 64)
      })

    original =
      Map.new(["ALCHEMY_DEV" | Map.keys(env)], fn key -> {key, System.get_env(key)} end)

    System.put_env(env)
    System.delete_env("ALCHEMY_DEV")
    ...
  ```
  It has a helper `read_config(env)` that reads `config/runtime.exs` with `Config.Reader.read!(env: env, target: :host)` and returns the `:r2` map. Its test "production receives the bucket credentials" reads `:prod` config **without** a Creem key, so it would start raising once the guard exists. Its test "production rejects each missing or empty R2 setting" is the pattern the new tests copy:
  ```elixir
  for key <- ~w(R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET R2_ENDPOINT),
      value <- [nil, ""] do
    System.put_env(%{key => value})

    assert_raise RuntimeError, "#{key} is required in production", fn ->
      read_config(:prod)
    end

    System.put_env(key, Map.fetch!(@r2_env, key))
  end
  ```
  (`System.put_env/1` with a `nil` value deletes the variable.)

Conventions: Elixir is formatted with `mix format`. Code carries **no prose comments** (ADR 0001); the comment ratchet fails the build if you add `#` comments. Explain things in names, in the test name, and in the ADR.

## Commands you will need

Run backend commands from `apps/backend`. Backend tests need PostgreSQL on `postgresql://postgres:postgres@localhost:51214` (the default in `config/test.exs`), or set `TEST_DATABASE_URL`. If you have Docker: `docker run -d --rm -p 51214:5432 -e POSTGRES_PASSWORD=postgres postgres:18.6-alpine`.

| Purpose | Command | Expected on success |
| --- | --- | --- |
| Format check | `mix format --check-formatted` | exit 0 |
| Compile | `mix compile --warnings-as-errors` | exit 0 |
| Config tests | `mix test test/phemera/object_store/runtime_config_test.exs` | all pass |
| Billing tests | `mix test test/phemera/billing_test.exs test/phemera/billing_creem_test.exs` | all pass |
| Full repo gate (from repo root) | `nub run verify` | exit 0 |

## Scope

**In scope**:

- `apps/backend/config/runtime.exs`
- `apps/backend/test/phemera/object_store/runtime_config_test.exs` (extend; do not create a second runtime-config test file)
- `docs/adr/0010-billing-with-creem.md` (one bullet, line 80)

**Out of scope**:

- `apps/backend/lib/phemera/billing.ex` and `billing/creem.ex`. Local mode stays exactly as it is for dev and tests; this plan only makes production refuse to start without the key.
- `infra/*.ts`. The deploy already supplies the key.
- `config/test.exs`, `config/dev.exs`.

## Git workflow

- Branch: `advisor/002-creem-key-required-in-prod`
- One commit. Message style follows the repo's conventional commits, e.g. `fix: refuse to boot production without CREEM_API_KEY`
- Do not push or open a PR unless told to.

## Steps

### Step 1: Extend the existing runtime-config test (failing first)

Edit `apps/backend/test/phemera/object_store/runtime_config_test.exs`. Do not create a new test file.

1. In `setup`, add the Creem key to the second map passed to `Map.merge`, so every existing production read has one and `on_exit` restores it:
   ```elixir
   env =
     Map.merge(@r2_env, %{
       "DATABASE_URL" => "postgresql://postgres:postgres@localhost/phemera_test",
       "SECRET_KEY_BASE" => String.duplicate("a", 64),
       "CREEM_API_KEY" => "test-creem-key"
     })
   ```
2. Next to the existing `read_config/1` helper, add:
   ```elixir
   defp read_creem(env) do
     @runtime_config
     |> Config.Reader.read!(env: env, target: :host)
     |> Keyword.fetch!(:phemera)
     |> Keyword.fetch!(:creem)
   end
   ```
3. Add three tests, using these exact names (they explain the intent, since code carries no comments):
   ```elixir
   test "production receives the Creem API key" do
     assert read_creem(:prod).api_key == "test-creem-key"
   end

   test "production rejects a missing or empty Creem API key" do
     for value <- [nil, ""] do
       System.put_env(%{"CREEM_API_KEY" => value})

       assert_raise RuntimeError, "CREEM_API_KEY is required in production", fn ->
         read_creem(:prod)
       end
     end
   end

   test "alchemy dev production runs billing in local mode without a Creem API key" do
     System.delete_env("CREEM_API_KEY")
     System.put_env("ALCHEMY_DEV", "true")

     assert read_creem(:prod).api_key in [nil, ""]
   end
   ```

**Verify**: `mix test test/phemera/object_store/runtime_config_test.exs` → every pre-existing test plus "production receives the Creem API key" and "alchemy dev production runs billing in local mode..." pass, and **only** "production rejects a missing or empty Creem API key" fails (no error is raised yet). If any other test fails, STOP: the environment assumptions in this plan are wrong.

### Step 2: Add the guard to `config/runtime.exs`

1. Just below the `r2 = %{ ... }` map (after line 59), read the key once:
   ```elixir
   creem_api_key = unwrap_redacted.(System.get_env("CREEM_API_KEY"))
   ```
2. Extend the existing production block (lines 63–69) so it reads:
   ```elixir
   if config_env() == :prod and not alchemy_dev? do
     for key <- [:access_key_id, :secret_access_key, :bucket, :endpoint] do
       unless is_binary(r2[key]) and r2[key] != "" do
         raise "R2_#{key |> Atom.to_string() |> String.upcase()} is required in production"
       end
     end

     unless is_binary(creem_api_key) and creem_api_key != "" do
       raise "CREEM_API_KEY is required in production"
     end
   end
   ```
3. In the `creem:` map, replace `api_key: unwrap_redacted.(System.get_env("CREEM_API_KEY")),` with `api_key: creem_api_key,`.

Do not change anything else in the file.

**Verify**:

- `mix format --check-formatted` → exit 0 (if not, run `mix format config/runtime.exs test/phemera/object_store/runtime_config_test.exs` and recheck)
- `mix test test/phemera/object_store/runtime_config_test.exs` → 0 failures, including the 3 new Creem tests

### Step 3: Confirm the guard from the shell, outside ExUnit

From `apps/backend`:

```sh
env -i PATH="$PATH" HOME="$HOME" LANG=C.UTF-8 \
  DATABASE_URL=postgres://u:p@localhost/db \
  SECRET_KEY_BASE=$(printf 'k%.0s' $(seq 64)) \
  R2_ACCESS_KEY_ID=x R2_SECRET_ACCESS_KEY=x R2_BUCKET=x R2_ENDPOINT=https://x \
  elixir -e 'Config.Reader.read!("config/runtime.exs", env: :prod)' 2>&1 | grep -c "CREEM_API_KEY is required in production"
```

**Verify**: prints `1`. Before this plan the same command printed `0`, because the config loaded with `api_key: nil`.

Then the same command with `ALCHEMY_DEV=true` added after `LANG=C.UTF-8` → prints `0` (dev stays in local mode).

### Step 4: Existing billing tests still pass

**Verify**: `mix test test/phemera/billing_test.exs test/phemera/billing_creem_test.exs` → 0 failures. Tests run with `config_env() == :test`, so the guard never runs there.

### Step 5: Update ADR 0010

In `docs/adr/0010-billing-with-creem.md`, line 80 (the `creem:` bullet), append one sentence at the end of the bullet:

> Production outside `ALCHEMY_DEV` refuses to boot without `CREEM_API_KEY`, so a lost secret can't turn on local mode and grant plans for free.

**Verify**: `grep -c "refuses to boot without \`CREEM_API_KEY\`" docs/adr/0010-billing-with-creem.md`→`1`.

### Step 6: Full gate

**Verify**: from the repo root, `nub run verify` → exit 0.

## Test plan

- Three new tests in the existing `apps/backend/test/phemera/object_store/runtime_config_test.exs` (Step 1): prod with key, prod without key (nil and empty string), alchemy-dev without key.
- The existing tests in that file keep passing because `setup` now supplies a Creem key. Without that change, "production receives the bucket credentials" and "production unwraps Alchemy redacted credentials" would start raising.

## Done criteria

- [ ] `mix test test/phemera/object_store/runtime_config_test.exs` → 0 failures, with the 3 new Creem tests present
- [ ] `test ! -e apps/backend/test/phemera/runtime_config_test.exs` (no duplicate test file was created)
- [ ] Step 3 shell command prints `1` without `ALCHEMY_DEV`, `0` with it
- [ ] `grep -c 'CREEM_API_KEY is required in production' apps/backend/config/runtime.exs` → `1`
- [ ] `mix compile --warnings-as-errors` and `mix format --check-formatted` exit 0
- [ ] `nub run verify` exits 0
- [ ] `git status --short` lists only the three in-scope files
- [ ] `plans/README.md` status row for 002 updated

## STOP conditions

- The precondition or drift check fails.
- In Step 1, the "boots with a key" or the "alchemy dev" test fails before any code change. That means `runtime.exs` raises earlier for some other env var this plan didn't anticipate. Report which message it raised.
- `nub run verify` fails in an area unrelated to billing or config.
- You find yourself wanting to change `billing.ex` or `creem.ex`. That's out of scope.

## Maintenance notes

- Any new secret whose absence silently weakens production (rather than making it fail) belongs in the same `config_env() == :prod and not alchemy_dev?` block.
- A reviewer should check that the guard sits inside the `alchemy_dev?` exclusion. Without it, `alchemy dev` stops booting.
- Deferred: a runtime defense in `Creem.local?/0` itself (for example, tie it to `config_env()`). That isn't needed while the boot guard exists, and it would touch billing code paths that have characterization tests.
