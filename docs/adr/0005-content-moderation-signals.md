# ADR 0005: Content moderation signals

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Uploads carry plaintext hashes the server can match against known-bad lists without seeing the content.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/lib/content-signals.ts`

- **`ContentSignals`**: * * Plaintext hashes the server matches against known-bad lists (NCMEC, StopNCII, * MalwareBazaar). The server keeps them only when they match.

### `apps/backend/lib/phemera/moderation/hash_list.ex`

- **`@pdq_threshold 31`**: Meta's recommended PDQ match threshold for 256-bit hashes.

### `apps/backend/lib/phemera/moderation/signals.ex`

- **`@min_pdq_quality 50`**: Meta recommends ignoring PDQ hashes below this quality score.

### `apps/backend/lib/phemera/uploads.ex`

- **`finish`**: Screening runs before the multipart commit, so a match never becomes a readable object.

### `apps/backend/priv/repo/migrations/20260927000000_create_moderation_tables.exs`

- **`add :pdq, :"bit(256)"`**: PDQ rows repeat the digest as bit(256) so matching can use bit_count.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
