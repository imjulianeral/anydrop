# Plan 001: `.gitignore` stops hiding web source files and the ADRs

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Where to run this plan**: in the owner's main checkout at `/home/scrtx/Documents/Projects/phemera`, **not** in a fresh git worktree or clone. The files this plan rescues are ignored and untracked, so they exist only in that working directory. A worktree made from `HEAD` will not contain them and the plan cannot work there.
>
> **Drift check (run first)**: `sed -n 15p .gitignore` must print exactly `docs`, and `git ls-files apps/web/src/components/docs docs | wc -l` must print `0`. If either differs, someone has already changed this; STOP and report.

## Status

- **Priority**: P1 (blocks every other plan)
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: dx / docs
- **Planned at**: commit `202199fc4` plus the uncommitted working tree as of 2026-12-14 (HEAD is from 2026-09-28; about 409 files were uncommitted when this was written)

## Why this matters

The root `.gitignore` contains a bare `docs` line. A pattern without a slash matches **any** directory named `docs` at any depth, so it hides two things:

1. `apps/web/src/components/docs/` — six React components (about, privacy, privacy-es, terms, terms-es, security pages). Seven route files plus `apps/web/src/prerender.tsx` import them. Git has never tracked them, so the moment the current work is committed, a clean clone or a deploy fails to build those routes. Nothing warns, because `nub run verify` checks the working directory, not a clean checkout.
2. The root `docs/` folder — 18 ADRs (`docs/adr/`), 11 issue drafts (`docs/issues/`) and the design docs. ADR 0001 says code carries no comments and that reasons live in `docs/adr/` instead. The comment ratchet deletes in-code rationale and moves it there, yet none of it has ever been committed. It exists only on one disk, with no history and no review.

This plan narrows the ignore rules so both folders become visible to git, and it removes two stale Rails-era leftovers in the same file. **It does not commit anything.** The owner commits afterwards (see "Hand-back").

## Current state

- `.gitignore` (15 lines). Lines 11–15 as they are today:
  ```
  11 apps/backend/vendor/bundle
  12 apps/backend/config/master.key
  13 apps/web/dist
  14 .vitest
  15 docs
  ```
  Line 15 came in with commit `5717a89b2` ("chore: fix lint errors"), probably so that lint would skip the root `docs/`. Lines 11–12 are Rails paths: the backend is Phoenix/Elixir now, and no `.rb` file exists under `apps/`.
- `git check-ignore -v apps/web/src/components/docs/about-page.tsx` prints `.gitignore:15:docs	apps/web/src/components/docs/about-page.tsx`.
- Importers of the hidden components (these are what break): `apps/web/src/routes/about.tsx`, `routes/security.tsx`, `routes/privacy.tsx`, `routes/terms.tsx`, `routes/es/terminos.tsx`, `routes/es/privacidad.tsx`, `apps/web/src/prerender.tsx`. For example `routes/about.tsx:3`: `import { AboutPage } from "#/components/docs/about-page.tsx";`
- `PLAN.md` at the repo root is a finished, stale plan. It tells readers to edit `apps/backend/config/routes.rb` and `apps/backend/app/controllers/api/v1/short_links_controller.rb`, which do not exist (the backend is Phoenix). The feature it describes has shipped. Agents read root markdown files, so it actively misleads them. Nothing else in the repo links to it.
- Lint and format tools (`oxlint`, `oxfmt`, run by `nub run check`) respect `.gitignore`. Once the folders stop being ignored, those tools will check them for the first time. The oxlint rule `func-style` is already off for `apps/web/**` (see `oxlint.config.ts:108-110`), so the components should lint clean. Some markdown files in `docs/` are not yet formatted to oxfmt's rules; Step 4 handles that.
- No comment lines and no credential-like strings were found in these files when this plan was written. Step 2 re-checks that.

## Commands you will need

| Purpose | Command (run from repo root) | Expected on success |
| --- | --- | --- |
| Lint + format check + comment ratchet | `nub run check` | exit 0 |
| Format specific paths | `nubx oxfmt <paths>` | exit 0 |
| Root unit tests | `nub run test` | all pass |
| Web unit tests | `nub run --filter web test` | all pass |

`nub` is the project's package manager and runner. Never use `npm`, `npx`, `pnpm`, `yarn` or `node` directly.

## Scope

**In scope** (the only files you may modify):

- `.gitignore`
- `PLAN.md` (delete it)
- Files under `apps/web/src/components/docs/` and `docs/`, **only** as rewritten by `nubx oxfmt` in Step 4. No hand edits to their content.

**Out of scope**:

- Every other file. In particular do not edit the ADR or issue _content_, and do not "fix" anything you read in them.
- `oxlint.config.ts`, `oxfmt.config.ts`, `.eslintignore`, `.prettierignore`. Only touch these under the STOP-then-report path in Step 5.
- Any `git add`, `git commit`, `git stash` or branch operation. The owner commits this together with the rest of the working tree.

## Git workflow

No commits, no branches. This plan only changes files in the working directory. The owner reviews the diff and commits.

## Steps

### Step 1: Narrow `.gitignore`

Edit `.gitignore`:

- Delete line 15 (`docs`).
- Delete line 11 (`apps/backend/vendor/bundle`) and line 12 (`apps/backend/config/master.key`).

Leave every other line as it is. The file should then read, in order: `node_modules`, `.cache-nub`, `.env*`, `!.env.example`, `*.log`, `.DS_Store`, `.alchemy`, `apps/backend/log`, `apps/backend/tmp`, `apps/backend/storage`, `apps/web/dist`, `.vitest`.

**Verify**:

- `git check-ignore -v apps/web/src/components/docs/about-page.tsx docs/adr/0001-no-code-comments.md; echo "exit=$?"` → prints only `exit=1` (nothing is ignored).
- `git check-ignore -q .env && echo env-still-ignored` → `env-still-ignored`.
- `git check-ignore -q apps/backend/log && echo log-still-ignored` → `log-still-ignored`.

### Step 2: Screen the newly visible files for secrets

These files are about to be committed for the first time, so check them before they are.

Run:

```sh
grep -rnIl -E '(sk_(live|test)_[A-Za-z0-9]{16,}|creem_(test|live)_[A-Za-z0-9]{12,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(api[_-]?key|secret|token|password)["'"'"' ]*[:=] *["'"'"'][A-Za-z0-9_\-]{20,})' docs apps/web/src/components/docs
```

**Verify**: the command prints nothing (exit 1). This exact command returned exit 1 when the plan was written. The docs mention key _prefixes_ such as `creem_test_` in prose, and the pattern deliberately requires a long value after the prefix so those mentions don't match.

If it prints any file name, STOP. Report **only the file path and line number** — never paste the matching text, even into your report.

### Step 3: Delete the stale `PLAN.md`

Run `rm PLAN.md`.

**Verify**:

- `test ! -e PLAN.md && echo gone` → `gone`
- `grep -rn "PLAN.md" README.md AGENTS.md apps/*/README.md apps/web/AGENTS.md docs 2>/dev/null` → no output.

### Step 4: Format the newly visible files

Run:

```sh
nubx oxfmt apps/web/src/components/docs docs
```

This uses the repo's `oxfmt.config.ts` automatically. It may rewrap markdown tables and lists. That is expected; do not review the content changes beyond confirming that only whitespace and layout changed.

**Verify**: `nubx oxfmt --check apps/web/src/components/docs docs` → exit 0.

### Step 5: Run the repo checks

Run `nub run check`.

**Verify**: exit 0.

If it fails:

- If the failure is an **oxlint** error inside `apps/web/src/components/docs/*.tsx`, run `nubx oxlint --fix apps/web/src/components/docs` once and rerun `nub run check`.
- If `check:comments` (the comment ratchet) reports comments in a newly visible file, STOP and report the file and line. ADR 0001 says comments must be triaged, not deleted blindly.
- Any other failure: STOP and report the output.

### Step 6: Run the unit tests

**Verify**:

- `nub run test` → all pass.
- `nub run --filter web test` → all pass.

### Step 7: Confirm the end state

Run:

```sh
git status --short -- .gitignore PLAN.md docs apps/web/src/components/docs
```

**Verify**: the output contains exactly these four kinds of line (order may differ):

- ` M .gitignore`
- ` D PLAN.md`
- `?? apps/web/src/components/docs/`
- `?? docs/`

## Test plan

No new tests. This is a repository-hygiene change; the evidence is the `git check-ignore` and `git status` output above plus a green `nub run check`. The real proof, a clean-clone build, only becomes possible once the owner commits (see Hand-back).

## Done criteria

- [ ] `git check-ignore apps/web/src/components/docs/about-page.tsx docs/adr/README.md` exits 1
- [ ] `test ! -e PLAN.md`
- [ ] `nub run check` exits 0
- [ ] `nub run test` and `nub run --filter web test` exit 0
- [ ] `git status --short -- .gitignore PLAN.md docs apps/web/src/components/docs` shows the four lines from Step 7
- [ ] No `git add` or commit was made (`git log -1 --format=%h` still prints the same SHA as before you started)
- [ ] `plans/README.md` status row for 001 updated

## STOP conditions

Stop and report (do not improvise) if:

- The drift check at the top fails (line 15 isn't `docs`, or the folders are already tracked).
- Step 2's secret screen matches anything. Report path and line only, never the value.
- The comment ratchet flags a newly visible file (Step 5).
- `nub run check` fails for a reason other than formatting or lint in the newly visible files.
- You find you are in a worktree or clone where `apps/web/src/components/docs/` doesn't exist.

## Hand-back (for the owner, not the executor)

After this plan, the owner should:

1. Review `git diff .gitignore` and the list of newly visible files. If some root docs are meant to stay private (for example the `*-plan.md` design docs), ignore them individually with anchored lines such as `/docs/always-on-e2e-plan.md`. Never add a bare folder name again.
2. Commit the working tree: this plan's changes plus the roughly 400 uncommitted files. Reviewable chunks are better than one commit. Every later plan in `plans/` assumes this has happened.
3. Prove a clean checkout builds:
   ```sh
   rm -rf /tmp/phemera-clean && git clone . /tmp/phemera-clean && cd /tmp/phemera-clean \
     && nub install && nub run --filter web build
   ```
   Expected: the build succeeds and `apps/web/dist/` is produced.

## Maintenance notes

- Ignore patterns in this repo should be anchored (`/name` or `path/name`). A bare folder name matches at every depth, which is how this happened.
- The `docs/` tree will now be linted and format-checked by `nub run check`. If that becomes noisy for prose, exclude it in `oxfmt.config.ts` `ignorePatterns`, which affects formatting only, rather than in `.gitignore`, which affects version control.
- ADR 0001 relies on `docs/adr/` being the durable record. Once tracked, reviewers can hold PRs to "update the ADR with the code" as the ADR asks.
