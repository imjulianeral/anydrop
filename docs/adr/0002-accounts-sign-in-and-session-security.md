# ADR 0002: Accounts, sign-in and session security

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Accounts sign in with passkeys, Google, GitHub or email and password. Sessions are served first-party on each origin under `/auth/*`. These records cover the security-relevant choices in that flow.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/backoffice/src/components/shell.tsx`

- **`await logout(csrfToken).catch(() => null);`**: Whether or not the server answered, ask it again who is here.

### `apps/backoffice/src/lib/auth.ts`

- **`AccountSession`**: * * The account session, served on this origin at `/auth/*` like the website's * (apps/web/src/lib/auth.ts). The backoffice only ever signs in and out: an * account is created, and its passkeys and password managed, on the website.
- **`TRANSIENT_STATUSES`**: The proxy's answers while the backend restarts or is out of reach.
- **`REPEATABLE_PATHS`**: Beyond reads, only requests whose repeat changes nothing: signing out twice still leaves the browser signed out.

### `apps/web/src/components/account/email-forms.tsx`

- **`EMAIL_PATTERN`**: As permissive as the server: the real check is the emailed link.
- **`passwordStrength`**: * * Length-weighted strength score, 0-4, for feedback while typing. Length is * what counts (NIST SP 800-63B), so a mix of character kinds only nudges the * score and can't rescue a password under the minimum.

### `apps/web/src/components/account/email-link-pages.tsx`

- **`linkToken`**: * * The token of an emailed link. It travels in the URL fragment, which * browsers never send to a server or include in a referrer.
- **`ConfirmEmail`**: * * Where a confirmation email lands. Confirming takes a press of the button, * so a mail scanner that only opens the link doesn't confirm anything. * * In any browser other than the one that signed up, the server also asks for * the sign-up's password, so a link for a sign-up someone else started can't * switch on their password for this address.

### `apps/web/src/components/account/password-section.tsx`

- **`verifiedEmails`**: Google and GitHub have already verified their own addresses; any other gets a link.
- **`removeBlocked`**: An unconfirmed address can't sign in, so removing it locks nobody out.

### `apps/web/src/components/account-menu.tsx`

- **`sensitive`**: * * Performs a sensitive change. When the server asks for a fresh check, the * person confirms with one of their passkeys, or their password, or Google * or GitHub, and the change is retried — no separate "verify" step to * manage. Resolves false when the change didn't happen here: the person * backed out, or went to Google or GitHub to confirm.

### `apps/web/src/lib/account-devices.ts`

- **`device`**: Account routes prove the person with the cookie and the device with this header.

### `apps/web/src/lib/auth.ts`

- **`authUpload`**: * * Sends a file as the raw request body. Uploading the same file again stores * the same thing, so dropped connections are retried like reads.
- **`requestPasswordReset`**: * Answers the same whether or not the address has an account.
- **`SignalApi`**: WebAuthn Signal API: keeps password managers in sync with this site so people never have to clean up stale passkeys themselves. Unsupported browsers skip it.

### `apps/backend/priv/repo/migrations/20261010000000_add_email_password_sign_in.exs`

- **`alter table(:user_identities) do`**: An "email" identity signs in with a password. Its subject is the lowercased address, so the existing (provider, subject) index keeps one account per address.

### `apps/backend/config/config.exs`

- **`config :argon2_elixir`**: Account passwords use Argon2id with the parameters RFC 9106 recommends for memory-constrained servers: 64 MiB of memory (2^16 KiB), 3 passes and 4 lanes. Raise `m_cost` first if the container gets more memory.

### `apps/backend/lib/phemera/auth.ex`

- **`@reset_seconds 15 * 60`**: A reset link signs its holder in, so it stays short-lived like the magic links `mix phx.gen.auth` generates. A confirmation link only confirms.
- **`oauth_scope`**: Enough to read the account's addresses and find its verified primary one.
- **`oauth_nonce`**: Only OpenID Connect has ID tokens to bind a nonce to.
- **`provider_picture`**: Only keeps HTTPS photos the provider itself serves, so the client never loads an arbitrary URL from the claims.
- **`throttle_confirmation`**: Password guesses against one link, counted outside the transaction so a wrong guess (which rolls back) still counts.
- **`{:ok, {:existing, identity}} ->`**: Someone else's account. Answer as if the link was sent, and tell the owner of the address instead.
- **`claim_email`**: Gives the address to `owner`'s account. An unconfirmed claim on it never blocks a new one: nobody proved they own the address, so the older claim goes, along with its account if that was its only way to sign in.
- **`email_allowed`**: Caps how often one address is written to, whoever asks.
- **`link_data`**: The link stops working if the identity's address changes afterwards.
- **`origin: origins()`**: Passkeys belong to the website's domain, and the backoffice is a subdomain of it, so one passkey signs in on both.

### `apps/backend/lib/phemera/auth/identity.ex`

- **`|> put_change(:hashed_password, Argon2.hash_pwd_salt(password))`**: Hashed here rather than in `prepare_changes/2`, which would hold the database transaction open for the whole hash.

### `apps/backend/lib/phemera_web/controllers/auth_controller.ex`

- **`pending = if identity, do: identity.id, else: Ecto.UUID.generate()`**: The same value shape either way, so the cookie doesn't give away whether the address already had an account.
- **`{:ok, :updated} -> conn |> sign_in(user) |> json(%{ok: true, status: …`**: The account's other sessions ended with the old password; this browser gets a new one.
- **`oauth_failed`**: GitHub lets people sign in before they verify an address.

### `apps/backend/lib/phemera_web/controllers/dashboard_controller.ex`

- **`plug AccountDevice, required: true`**: Guests prove only the device; signed-in people also send the account cookie.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
