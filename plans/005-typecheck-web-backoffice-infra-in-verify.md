# Plan 005: `nub run verify` typechecks the web app, the service worker, the backoffice and the infra code

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report — do not improvise. When done, update the status row for this plan in `plans/README.md` — unless a reviewer dispatched you and told you they maintain the index.
>
> **Precondition**: plan 001 is done and the owner has committed the working tree. Check: `git ls-files apps/web/src/components/docs | wc -l` prints `6` or more. If it prints `0`, STOP.
>
> **Drift check (run first)**: `grep -c '"typecheck"' package.json apps/web/package.json apps/backoffice/package.json` should print `0` for all three files, and `grep -c '"typecheck"' apps/e2e/package.json` should print `1`. If a typecheck script already exists in any of the first three, compare it with this plan; STOP if it differs.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-stop-gitignore-hiding-source-and-adrs.md (and the owner's commit after it)
- **Category**: dx
- **Planned at**: commit `202199fc4` plus the uncommitted working tree as of 2026-12-14

## Why this matters

Vite and Vitest strip TypeScript types without checking them. Today the only `tsc` run in `nub run verify` is for the e2e tests. So a type error in the web app (for example in the 1,300-line `share-app.tsx`), the backoffice, the service worker, or the deploy code (`alchemy.run.ts`, `infra/*.ts`) passes the gate and only shows up in an editor, or in production.

All four projects typecheck clean today (checked when this plan was written, about one second each with TypeScript 7). Adding the gate now costs nothing and stops errors from piling up unseen.

## Current state

- Root `package.json`, `scripts.verify` (one line):
  ```json
  "verify": "nub run check && nub run test && nub run --filter web --filter backoffice test && nub run --filter phemera-e2e typecheck && nub run verify:backend && nub run --filter phemera-e2e test:changed",
  ```
  There is no root `typecheck` script.
- Root `tsconfig.json` covers the infra code: `"include": ["alchemy.run.ts", "infra/**/*.ts"]`, `"exclude": ["apps", "vendors", "node_modules", "infra/**/*.test.ts"]`, `"noEmit": true`.
- `apps/web/package.json` scripts: `dev`, `generate-routes`, `build`, `preview`, `test`. No typecheck. `apps/web/tsconfig.json` (`noEmit: true`, excludes `sw`) covers `src/` and `build/`. The service worker has its own `apps/web/sw/tsconfig.json`.
- `apps/backoffice/package.json` scripts: `dev`, `generate-routes`, `build`, `preview`, `test`. No typecheck. `apps/backoffice/tsconfig.json` exists (`noEmit`).
- **The exemplar to copy**: `apps/e2e/package.json` has `"typecheck": "tsc -p tsconfig.json"`, and `verify` runs it with `nub run --filter phemera-e2e typecheck`.
- `typescript` (`^7.0.2`) is already a devDependency of the root, web and backoffice packages. Nothing needs installing.
- `AGENTS.md` line 7 describes the `verify` order: "It stops at the first failure: lint, unit tests, the e2e typecheck, backend tests, then the e2e tests your uncommitted changes touch".

## Commands you will need

| Purpose | Command (repo root) | Expected on success |
| --- | --- | --- |
| Root (infra) typecheck | `nub run typecheck` | exit 0 |
| Web + backoffice typecheck | `nub run --filter web --filter backoffice typecheck` | exit 0 |
| Full gate | `nub run verify` | exit 0 |

`nub` is the project's runner. Never use `npm`, `npx`, `pnpm`, `yarn` or `node` directly.

## Scope

**In scope**:

- `package.json` (root): add `typecheck`, extend `verify`
- `apps/web/package.json`: add `typecheck`
- `apps/backoffice/package.json`: add `typecheck`
- `AGENTS.md`: line 7, the sentence listing verify's steps

**Out of scope**:

- Any `tsconfig.json`. Don't loosen or tighten compiler options.
- Any source file. If a typecheck fails, STOP. Don't "fix" types to get green.
- `infra/**/*.test.ts` typechecking (excluded by the root tsconfig on purpose; see Maintenance notes).
- The lockfile (`nub.lock`). No dependency changes.

## Git workflow

- Branch: `advisor/005-typecheck-in-verify`
- One commit, e.g. `chore: typecheck web, backoffice and infra in verify`
- Do not push or open a PR unless told to.

## Steps

### Step 1: Add the package scripts

1. `apps/web/package.json`, inside `"scripts"`, after `"test"`:
   ```json
   "typecheck": "tsc -p tsconfig.json && tsc -p sw/tsconfig.json"
   ```
2. `apps/backoffice/package.json`, inside `"scripts"`, after `"test"`:
   ```json
   "typecheck": "tsc -p tsconfig.json"
   ```
3. Root `package.json`, inside `"scripts"`, in alphabetical position (after `"test"`):
   ```json
   "typecheck": "tsc -p tsconfig.json",
   ```

Keep valid JSON (mind the commas).

**Verify**:

- `nub run typecheck` → exit 0
- `nub run --filter web --filter backoffice typecheck` → exit 0

### Step 2: Prove the gate catches an error

Create a throwaway file `apps/web/src/typecheck-probe.ts` containing exactly:

```ts
export const typecheckProbe: number = "not a number";
```

**Verify**: `nub run --filter web typecheck` → **non-zero exit**, with an error mentioning `typecheck-probe.ts`.

Then delete the file: `rm apps/web/src/typecheck-probe.ts`.

**Verify**: `test ! -e apps/web/src/typecheck-probe.ts && nub run --filter web typecheck` → exit 0.

### Step 3: Wire it into `verify`

In root `package.json`, change `verify` to insert the two typecheck commands right after `nub run check &&`:

```json
"verify": "nub run check && nub run typecheck && nub run --filter web --filter backoffice typecheck && nub run test && nub run --filter web --filter backoffice test && nub run --filter phemera-e2e typecheck && nub run verify:backend && nub run --filter phemera-e2e test:changed",
```

Everything after the inserted part stays exactly as it was.

**Verify**: `grep -c 'nub run check && nub run typecheck && nub run --filter web --filter backoffice typecheck && nub run test' package.json` → `1`.

### Step 4: Update AGENTS.md

In `AGENTS.md` line 7, change `It stops at the first failure: lint, unit tests, the e2e typecheck, backend tests,` to `It stops at the first failure: lint, typechecks (infra, web, service worker, backoffice), unit tests, the e2e typecheck, backend tests,`. Change nothing else in the file.

**Verify**: `grep -c 'typechecks (infra, web, service worker, backoffice)' AGENTS.md` → `1`.

### Step 5: Full gate

**Verify**: `nub run verify` → exit 0.

## Test plan

No unit tests. The gate itself is the test. Step 2 proves it fails on a real type error and passes again once the error is gone.

## Done criteria

- [ ] `nub run typecheck` exits 0
- [ ] `nub run --filter web --filter backoffice typecheck` exits 0
- [ ] Step 2 probe produced a non-zero exit, and the probe file no longer exists
- [ ] `grep -c 'nub run typecheck' package.json` → `1` or more, and `verify` contains it before `nub run test`
- [ ] `nub run verify` exits 0
- [ ] `git status --short` lists only `package.json`, `apps/web/package.json`, `apps/backoffice/package.json`, `AGENTS.md`
- [ ] `plans/README.md` status row for 005 updated

## STOP conditions

- The precondition or drift check fails.
- `nub run typecheck` or the web/backoffice typecheck fails in Step 1. Code has drifted since this plan was written (it was clean then). Report the error count and the first five errors; do not edit source to fix them.
- `nub run --filter web --filter backoffice typecheck` reports "no script" for one package. The workspace names may have changed; check the `"name"` fields and report.
- The probe in Step 2 does **not** fail. The gate isn't checking what it should; report.

## Maintenance notes

- `infra/**/*.test.ts` is excluded from the root tsconfig, so infra tests are type-stripped but not checked. Including them would need a test tsconfig with vitest types. That's a follow-up, not part of this plan.
- When a CI workflow is added, it should run `nub run verify` and so pick this up automatically.
- If TypeScript 7's `tsc` binary ever changes its name or flags, these four scripts are the only places to update.
