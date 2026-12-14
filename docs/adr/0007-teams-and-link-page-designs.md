# ADR 0007: Teams and link page designs

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Team plans let an owner invite members and design the team's short link page.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/components/link-page-editor.tsx`

- **`LinkPageEditor`**: * * Edits the team's short link page: logo, title and background, with the * page's own branded panel as a live preview. One design per team, changed by * its owner; every link from a team member's saved devices shows it.

### `apps/web/src/components/team-panel.tsx`

- **`TeamPanel`**: * * Enterprise teams: the owner invites people by email, and every member can * reach every other member's saved devices from anywhere.

### `apps/web/src/lib/link-design.ts`

- **`LinkDesignAccess`**: * * The design belongs to the team: its owner edits it, members only see it, * and accounts without a team keep the default look.

### `apps/web/src/routes/join.$token.tsx`

- **`JoinTeam`**: * * Where an emailed team invitation lands. Someone without an account creates * one here (Google and GitHub come back to this page) and joins in the same * step.

### `apps/backend/lib/phemera/auth.ex`

- **`delete_user`**: Deleting the owner cascades to their team and its link page design, whose images live in the files bucket rather than the database.

### `apps/backend/lib/phemera/teams.ex`

- **`from(i in Invitation`**: A new invitation replaces the person's pending one, so it reuses its seat.

### `apps/backend/priv/repo/migrations/20260927040000_create_teams.exs`

- **`create unique_index(:team_members, [:user_id])`**: One team per person keeps "my team" unambiguous in the app.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
