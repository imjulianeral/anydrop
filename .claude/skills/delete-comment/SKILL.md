---
name: delete-comment
description: Sweep code comments out of this repository following ADR 0001. Lists the comments the ratchet still allows (or any in a given path), classifies each as tautology, stale, excuse or decision record, deletes them, moves decisions into docs/adr, files excuses as drafts in docs/issues, then tightens the comment baseline. Use when asked to delete, triage or clean up comments, to shrink scripts/comments/baseline.json, or when `nub run check:comments` reports added comments.
argument-hint: "[path or glob to limit the sweep]"
---

# /delete-comment

Owned code in this repo carries no prose comments ([ADR 0001](../../../docs/adr/0001-no-code-comments.md)). This skill runs the triage that ADR describes. Arguments, if any, narrow the sweep to a path or glob.

## 1. Find the comments

```sh
nub run check:comments --list          # every comment the ratchet sees, as file:line
```

This covers TS/JS (oxlint `landmines-style/no-comments` with the baseline override turned off) and Elixir `#` comments under `apps/backend`. It already leaves out functional directives, generated files and shadcn/bklit registry copies (`REGISTRY_COPIES` in `oxlint.config.ts`), so don't sweep those. Elixir `@doc` and `@moduledoc` stay.

If arguments were given, keep only the matching lines. Read each comment together with the code right after it before deciding anything.

## 2. Classify every comment

| Verdict | Test | Action |
| --- | --- | --- |
| **Tautology** | The code, its names or its types already say this. This includes section banners (`# Helpers`), field docs that repeat the name, and test narration. | Delete. |
| **Stale** | Refers to code, vendors or behaviour that no longer exist (for example Stripe or Biome). | Delete. |
| **Excuse** | Lets a hack stand: "for now", "workaround", "on purpose", "matches the backend's…", "change both together", "public for tests", or a fixed timeout guess. | Delete, and write an issue draft (step 4). |
| **Decision record** | A non-obvious *why* that someone would undo by accident: a security property, a protocol or vendor constraint, a privacy guarantee, a value that must never change, or a cross-system contract. | Move it into an ADR (step 3), then delete it. |

If a comment is both an excuse and a decision record, treat it as an excuse and put the decision in the issue's Problem section.

Keep a ledger (`id verdict topic-or-issue`) in the scratchpad while you work. Report the totals at the end.

## 3. Decision records → ADRs

- Find the topic ADR in `docs/adr/README.md` (auth, crypto, transfers, devices, teams, domains, plans, billing, audience, backoffice, MCP, infra, web build, tooling, UI, legal). Add the decision under that ADR's `### \`file\`` heading as a bullet: `- **\`symbol\`**: decision`. Name the symbol, not a line number.
- If no topic fits, create the next-numbered ADR with the same shape (Status, Date, Origin, Context, Decisions, Consequences) and add it to the index.
- If a decision contradicts one already recorded, update that ADR. Don't add a second, conflicting bullet.

## 4. Excuses → issue drafts

Write `docs/issues/NNN-slug.md` with **Labels**, **Where** (file and symbol), **Problem**, **Suggested fix** and **Done when**, and add it to `docs/issues/README.md`. Group excuses that share one fix (for example every hand-copied backend constant) into a single issue. If `gh auth status` succeeds and the user agrees, file it with `gh issue create --body-file`.

## 5. Delete, and keep the code honest

- Delete the comment lines. For a JSX `{/* … */}` comment, delete the braces too.
- If deleting a comment leaves an empty `catch {}` or a no-op `() => {}`, say the intent in code. Don't put the comment back:
  - Use `bestEffort(() => …)` or `await bestEffortAsync(() => …)` for a call whose failure doesn't matter.
  - Use `promise.catch(ignoreFailure)` for fire-and-forget promises.
  - All three come from `apps/web/src/lib/best-effort.ts`.
  - Replace parse-or-skip `try` blocks with a guard such as `URL.canParse(x)`, or a small function that returns `null`.
- Every `oxlint-disable` keeps its reason after `--`. If the reason lived in a separate comment, move it into the directive.

## 6. Verify and tighten

Run each from the repo root:

```sh
nubx oxfmt <touched ts/tsx/js files>
(cd apps/backend && mix format <touched .ex/.exs files> && mix compile --warnings-as-errors && mix test)
(cd apps/web && nubx tsc --noEmit -p . && nubx vitest run)
(cd apps/backoffice && nubx tsc --noEmit -p .)
nub run check                       # ultracite + comment ratchet
nub run check:comments --update     # lock in the lower counts (only ever tightens)
```

Never run `--init` to make a failing check pass. It rewrites the baseline from the current counts, which can raise them.

## 7. Report

Give the verdict counts, the lines removed (`git diff --numstat` deletions on touched files), the ADRs and issues added, and what is still left in `scripts/comments/baseline.json`.
