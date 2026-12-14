# ADR 0001: No code comments

- Status: Accepted
- Date: 2026-11-24

## Context

The codebase had about 1,400 comments in owned code. Most repeated what the code already said. A few let a workaround stand without a fix, or described code that had since changed. The useful ones recorded decisions, but they were scattered across 276 files where nobody could review them together. Comments also don't get tested or type-checked, so they drift.

## Decision

Owned source code carries no prose comments. Each comment found is triaged:

| Kind | Meaning | Action |
| --- | --- | --- |
| Tautology | Repeats what the code already shows | Delete |
| Stale | Describes code or behaviour that no longer exists | Delete |
| Excuse | Lets a hack stand ("for now", "workaround", "kept in sync with") | Delete, and file an issue in `docs/issues/` |
| Decision record | An important, non-obvious decision | Move into an ADR in `docs/adr/` |

Still allowed:

- Functional directives: `oxlint-disable…`, `@ts-expect-error`, `/* @__PURE__ */`, `/// <reference …>`, licence headers. Every disable directive gives its reason after `--`.
- Generated files (`routeTree.gen.ts`) and code copied from shadcn/bklit registries (`components/ui`, `components/motion`, `components/charts`, …). Reinstalling the registry would bring the comments back.
- Elixir `@moduledoc` and `@doc` attributes. They are compiled documentation, not comments.

Explain intent in names. Explain rationale in an ADR or the PR description. When code swallows errors, it says so through `bestEffort`, `bestEffortAsync` or `ignoreFailure` (`apps/web/src/lib/best-effort.ts`) instead of an empty `catch {}` with a comment inside.

## Enforcement

- **TypeScript/JavaScript**: `landmines-style/no-comments` is an error in `oxlint.config.ts`, with no allowed prefixes and no TSDoc exemption (`publicApi: []`).
- **Elixir**: `#` comments are counted by `scripts/comments/elixir-comments.exs`.
- **Ratchet**: `scripts/comments/ratchet.ts` (`nub run check:comments`) compares comment counts per file against `scripts/comments/baseline.json`. It fails when a file gains comments or a new file has any. The oxlint rule is off only for the files in the baseline, so the editor flags comments everywhere else. When a file's count drops, `nub run check:comments --update` tightens the baseline. It never loosens it.
- **Repeating the sweep**: the `/delete-comment` skill (`.claude/skills/delete-comment/`) runs this triage on whatever is left in the baseline.

## Consequences

- Footguns that comments used to guard need another guard: a test, a type, or a name. For example, the `anyshare:` key-derivation labels in ADR 0003 must stay as they are, and the cross-implementation fixtures in `device_crypto_test.exs` and `server-sealed.test.ts` fail if they change.
- ADRs must be updated with the code they describe. Reviewers check the ADR index when a change touches a file listed there.
