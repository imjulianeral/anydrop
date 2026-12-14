# End-to-end tests

Browser tests for the website (`apps/web`) and the backoffice (`apps/backoffice`), written with [e2e](https://e2e.com) on its Playwright web engine. Every test is deterministic: no `agent.*` steps, so no model key is needed.

## Running

Prerequisites: the mise toolchain (`mise install`) and the local Postgres that `alchemy dev` starts on port 51214. Another Postgres works too; set `E2E_DATABASE_URL`.

```sh
cd apps/e2e
nub run test                      # the whole suite
nub run test:changed              # only the features your uncommitted changes touch
nub run test:branch               # only the features this branch touches, against main
nub run test:failed               # rerun what failed last time
nub run test:watch                # rerun affected tests on every save
nubx e2e run test/links.e2e.ts    # one file
nubx e2e run --tag team           # one feature
nubx e2e run --headed             # watch it
nubx e2e list --changed-since HEAD  # preview what test:changed would run, without starting anything
```

From the repository root, `nub run verify` runs the whole loop, fastest checks first, and stops at the first failure: lint and the comment ratchet, the unit tests, the e2e typecheck, the backend compile and tests, then `test:changed`.

The runner starts the stack itself (`support/stack.ts`) and stops it at the end:

1. Drops and recreates the `phemera_e2e` database, migrates it, and seeds three accounts (`support/seed.exs`): `free@e2e.test`, `team@e2e.test`, and the operator `operator@e2e.test`. One `mix do` does all four steps in one BEAM.
2. Starts Phoenix in dev mode on port 4100. Dev mode is needed for Swoosh's `/dev/mailbox`, where the tests read confirmation, reset and invitation emails.
3. Builds both Vite apps, in parallel with steps 1 and 2, and serves the production builds with `vite preview`: the website on 3100 and the backoffice on 3102. An app whose inputs have not changed since its last build is not rebuilt. The inputs are its git-visible files and `.env*` files, the root `nub.lock`, `package.json`, `tsconfig.json` and `infra/ports.ts`, and the `VITE_*` variables; their hash sits in `.stack/<app>.inputs`.

A cold start takes about 9 seconds, and about 2 when neither app changed. None of these ports clash with `alchemy dev`. If the stack is already running, the runner reuses it (`reuseExisting`): keep `nub run stack` open in another terminal and every run skips startup. The stack log is in `.e2e/logs/stack.log`, and each failed test's trace is in `.e2e/results/<test>/trace.md`.

## Running only what a change touches

`--changed-since <ref>` hands every file changed since the merge base with `<ref>`, uncommitted and untracked files included, to the `affected-features` filter (`support/affected.ts`). The filter needs no model. It maps each path to the feature tags of the `describe` blocks (`links`, `team`, `groups`, …) and runs only the tests carrying those tags:

- A changed test file runs its own tests.
- A file no browser can reach runs nothing: Markdown, `docs/`, `vendors/`, `infra/`, unit tests, backend tests, lint and deploy config.
- Any other file, in `support/`, `e2e.config.ts`, a lockfile, shared UI (`components/ui`, `lib/api.ts`, auth, routing) or anything the rules don't name, runs the whole suite.

So an unmapped file costs time, never coverage. When a new feature gets its own `describe` tag, add a rule for its paths in `TAG_RULES`; until then, its files run everything. Running every test in parallel (`--fully-parallel`) was measured no faster than per-file workers (73 to 115 s against 77 s) and failed a test under load, so the suite keeps the default.

## Coding agents

The e2e skill is linked into `.agents/skills/e2e` and `.claude/skills/e2e` from the installed package, so it follows `e2e` upgrades. `.mcp.json` registers `e2e mcp`: an agent opens a live session on the stack, walks a flow, gets the test line for each action, and can run one test to its failure with `open_session {test: "test/links.e2e.ts:58"}`. After a run, `.e2e/report.json` and `.e2e/results/<test>/trace.md` say what failed.

## How the suite is isolated

- **One network per test.** Every browser connects from 127.0.0.1, so Phemera would treat every test as the same nearby network. The `network` fixture (`support/phemera.fixture.ts`) gives each test its own `cf-connecting-ip`. Peers, the sign-up throttle and data counters then stay per test.
- **One account per test that changes account data.** `signIn(plan)` creates a confirmed account over `/auth`, on that plan in local billing mode, and puts its cookie in the browser. Links, groups, teams, devices and domains never leak between tests. Read-only tests share the seeded `free` and `team` sessions (`test/sessions.setup.e2e.ts`).
- **A real second device.** `RemotePeer` (`support/peer.ts`) joins the test's network over the API. It encrypts and decrypts with the web app's own `secret-crypto.ts` and `device-crypto.ts`, so nearby and group tests check real end-to-end encryption in both directions.
- **Switching accounts.** `app.clearState()` reopens the home page, whose boot sets an anonymous session cookie. `switchAccount` waits for that boot to finish before it sets the next cookie.

## What is covered

| File | Area |
| --- | --- |
| `nearby.e2e.ts` | Peer discovery, network isolation, encrypted message and file send and receive, notifications, copy, download, expiry and open limits, history |
| `groups.e2e.ts` | Plan gate, create, filter, encrypted group send, remove member, rename, delete |
| `devices.e2e.ts` | Plan gate, save, rename, claim a nearby device (accept or decline), remove, AI assistant MCP access, assistant sending to the browser over MCP |
| `links.e2e.ts` | Plan gates, URL, message and file links, QR codes, history, delete, view counts, redirects, missing key, passwords, open limits, zips, unknown codes |
| `link-page.e2e.ts` | Team requirement, title, logo, preview, branded link page, custom domains |
| `team.e2e.ts` | Plan gate, create, rename, invite, revoke, join by emailed link, members, remove, leave, delete |
| `dashboard.e2e.ts` | Plan gate, legacy `/dashboard` redirect, empty state, link counts, live links, devices, filters |
| `account.e2e.ts` | Email sign-in, sign-up with confirmation, password reset, rename, password change, account deletion, plan upgrade and cancel |
| `pricing.e2e.ts` | Monthly and yearly prices, plan comparison, choosing a plan through sign-up |
| `public-pages.e2e.ts`, `app-shell.e2e.ts` | About, Security, Privacy, Terms (EN and ES), navigation, theme, device filter |
| `backoffice.e2e.ts` | Operator sign-in, non-operators refused, overview ranges, plan links, account search and filters, sign-out |

## Not covered

- **Passkeys.** e2e has no WebAuthn virtual authenticator, so passkey sign-up, sign-in and management are untested.
- **Google and GitHub sign-in.** No OAuth providers are configured locally. Only the "currently unavailable" notice is checked.
- **Files over 100 MiB.** These take the streaming secretstream path with OPFS and R2 multipart uploads. e2e caps uploads at 50 MiB, and locally files go to disk, not R2.
- **Creem checkout.** Billing runs in local mode. Real checkout, the customer portal and webhooks are untested.
- **Time-based expiry.** The server clock can't be advanced. Open limits cover the expired-link screen instead.
- **Visitor analytics** by country or referrer. These need Cloudflare request headers.
- **PWA install, the share target and offline behaviour.**

## Pinning app bugs

When a test finds an app bug you can't fix yet, mark it `test.fail` and list it here. It passes while the bug exists and fails with `UNEXPECTED_PASS` once it is fixed; then remove the `.fail`. None are pinned now.
