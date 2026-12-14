# Authentication

Sharing with nearby devices stays available without an account. People can create an account in four ways:

- **Sign up with Google.** Afterwards, Phemera suggests creating a passkey.
- **Sign up with GitHub.** The same, for a GitHub account with a verified primary email address.
- **Create an account with a passkey.** Only a name and a passkey are needed. No email, password, Google or GitHub account.
- **Sign up with email.** An email address and a password of at least 12 characters. Phemera emails a link to confirm the address, and nobody can sign in until it is followed.

The sign-in modal has two tabs, **Sign in** and **Create account**. Signing in never creates an account. If a Google or GitHub account or a passkey has no Phemera account yet, the modal says so and switches to **Create account**. Signing up with a Google or GitHub account that already has an account signs in to that account instead.

Each account can have any number of passkeys, one connected Google account, one connected GitHub account, and one email address with a password. Under **Sign-in & security**, people can add, rename and remove passkeys, connect or disconnect Google and GitHub, add, change or remove the password, and delete the account. Phemera refuses to remove the last way to sign in.

## Email and password

The password code follows `mix phx.gen.auth` (Phoenix 1.8): the same changesets, the same hashed single-use email tokens, and the same rule that changing a password ends every session. The generator itself needs an HTML app, so its output was adapted to this JSON API and to the existing tables rather than run in place:

- The email address and password hash live on a `user_identities` row with `provider: "email"`, next to Google (`provider: "google"`) and GitHub (`provider: "github"`) identities. The address is stored lowercased.
- Confirmation and reset tokens use the existing `auth_tokens` table.
- The screens are in the React app. Emailed links open `/confirm-email#<token>` and `/reset-password#<token>`.

How it behaves:

- **Sign-up** always answers the same, whether or not the address has an account. A new address gets a confirmation link, valid for 24 hours. An address that already signs in gets a reminder email instead.
- **Confirming** takes a press of a button on the page, so a mail scanner that opens the link confirms nothing. The browser that signed up is signed in at once; any other browser still has to enter the password.
- **An unconfirmed address never blocks its owner.** A later sign-up with the same address replaces the earlier, unconfirmed one. Unconfirmed addresses are deleted after 7 days.
- **Forgot password** emails a link valid for 15 minutes. Setting the new password signs the account out everywhere, confirms the address, and signs this browser in.
- **Existing accounts** add a password under **Sign-in & security**. A Google or GitHub account can use that provider's address right away, since the provider has verified it. Any other address has to be confirmed by email first.

Password sign-in is throttled in PostgreSQL (`Phemera.Auth.Throttle`): 10 attempts per address and 30 per network in 15 minutes, 10 sign-ups per network, and 3 emails per address. A throttled request gets `429` with the code `rate_limited`.

When people create or use a passkey, they choose **Passkey app or phone** (this device, a password manager, or a phone through a QR code) or **Security key** (a YubiKey or another USB or NFC key). Phemera passes the choice to the browser as a WebAuthn hint. Browsers that ignore hints show their own chooser.

Passkeys are named automatically from their provider's AAGUID, such as "iCloud Keychain", "Google Password Manager" or "YubiKey 5 NFC". Unknown providers fall back to "Passkey" or "Security key". The list also shows whether each passkey is synced and when it was last used.

Account sign-in does not transfer device identities, file history, or encryption keys between browsers. Device access still requires the existing device token.

## Saved devices

Signed-in people can save devices to their account under **Devices** in the dock:

- **This device.** Saving the device you're signed in on happens right away.
- **Nearby devices.** A device on the same network can be saved without signing in on it. It shows a prompt ("<name> wants to save this device to their account"), and nothing changes until someone accepts on that device.

A saved device keeps the name its owner gave it. Every device saved to an account can see and send to the others from any network. When you sign in on a device later, Phemera recognises it if it's already saved. Signing in on someone else's device never claims it: the app offers **Save this device** instead, and a device saved to another account can't be taken over.

There are no invitations by nickname or device ID. Devices without a shared account or team only see each other on the same network. **Groups**, **Your devices**, **Create a link** and **Dashboard** in the dock belong to paid plans. For anyone whose plan doesn't include one, signed in or not, it opens a note naming the plan that does, with a way to choose it. See [billing.md](billing.md) for the plan of each feature and how it is enforced.

## Teams

Enterprise accounts can create one team and invite people by email. The email links to `/join/<token>`, where the invitee creates an account (or signs in) and joins. The link works once and expires after 7 days. Team members can reach each other's saved devices from anywhere, and the team shows up as a group for sending to everyone at once.

Operators set the plan from a release shell:

```sh
bin/phemera eval 'Phemera.Release.set_plan("person@example.com", "enterprise")'
```

Email delivery is described in [email.md](email.md).

## Setup

1. Create an OAuth client of type **Web application** in Google Cloud Console.
2. Configure the Google consent screen and test users.
3. Register `http://localhost:3000/auth/google/callback` as an authorized redirect URI for local development.
4. Put these values in the root `.env` before you run `nub run dev`:

   ```sh
   AUTH_ORIGIN=http://localhost:3000
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   ```

5. From `apps/backend`, run `mix ecto.migrate`. Google is optional; without it, accounts use passkeys or an email and password.

### GitHub

GitHub sign-in is optional too, and independent of Google.

1. In GitHub, open **Settings → Developer settings → OAuth Apps → New OAuth App**. Use an OAuth App, not a GitHub App: Phemera asks for the `user:email` scope to read the verified primary address.
2. Set **Homepage URL** to `AUTH_ORIGIN` and **Authorization callback URL** to `http://localhost:3000/auth/github/callback`. An OAuth App has one callback URL, so production needs its own app with `<AUTH_ORIGIN>/auth/github/callback`.
3. Generate a client secret and add both values to the root `.env`:

   ```sh
   GITHUB_CLIENT_ID=your-client-id
   GITHUB_CLIENT_SECRET=your-client-secret
   ```

### Running it

1. Restart the backend and frontend.
2. Open `http://localhost:3000` and select **Sign in**.

For a standalone Vite server, set `VITE_API_URL` to the Phoenix URL. The default auth proxy target is `http://localhost:4000`. Alchemy supplies the API URL automatically.

For production, set `AUTH_ORIGIN` to the exact HTTPS website origin, without a trailing slash. Register `<AUTH_ORIGIN>/auth/google/callback` in Google Cloud Console and `<AUTH_ORIGIN>/auth/github/callback` in the production GitHub OAuth App. Use the same hostname throughout sign-in. `localhost` and `127.0.0.1` have separate passkeys and cookies.

Auth must be served from the website's origin so the session cookie stays first-party. In production a Cloudflare zone route sends `phemera.link/auth/*` to the Api Worker, which forwards to Phoenix. In development the Vite dev server proxies `/auth` to the Api Worker on port 3001. Other hosts must serve `/auth/*` on the website origin the same way. The Google and GitHub secrets belong on the backend. Never use a `VITE_` variable for a secret. Alchemy reads them as redacted configuration. For production, Alchemy creates a Cloudflare Secrets Store secret with the `containers` scope and binds it to the backend container. Local development passes the redacted value to the local container.

## Security behavior

- Assent verifies Google OpenID Connect responses with state, nonce, and PKCE. GitHub is plain OAuth 2.0, with no ID token to carry a nonce, so its responses are checked with state and PKCE.
- Google subjects and GitHub account IDs identify accounts. Matching email addresses do not merge accounts, and a Google subject never matches a GitHub ID. Either provider can be connected to an existing account only by a signed-in person, and one Google or GitHub account belongs to at most one Phemera account.
- GitHub sign-in uses the account's primary email address and only if GitHub has verified it. Otherwise sign-in is refused with a message asking the person to verify it on GitHub. The GitHub access token is used once to read the profile and is never stored.
- Profile photos are kept only when the provider itself hosts them: `*.googleusercontent.com` for Google and `avatars.githubusercontent.com` for GitHub. The site's CSP allows images from those hosts and no other third party.
- Wax verifies passkey signatures, origin, relying party, user presence, and user verification.
- Discoverable credentials support sign-in without an email prompt.
- Passwords are hashed with Argon2id (`argon2_elixir`) using the parameters RFC 9106 recommends for memory-constrained servers: 64 MiB, 3 passes, 4 lanes. They are set in `config/config.exs`; tests use a cheap setting.
- A wrong password and an unknown address get the same answer in the same time: a dummy hash runs when there is no account.
- Email links carry their token in the URL fragment, which browsers never send to a server or put in a referrer. The database stores only token digests, and each token works once.
- Challenges expire after five minutes. PostgreSQL consumes each challenge once, including failed verification attempts.
- Account sessions expire after seven days. The database stores session token digests.
- Encrypted HttpOnly cookies use `SameSite=Lax` and `Secure` on HTTPS.
- Auth mutations require both the configured origin and a CSRF token.
- Sensitive changes (adding or removing a passkey, connecting or disconnecting Google or GitHub, setting or removing the password, deleting the account) require a verification within the last ten minutes. If the verification is older, the server answers `reauth_required`. The app then asks for one of the account's own passkeys (`allowCredentials`, so the browser goes straight to the right authenticator) and retries the change. Accounts without passkeys enter their password, and accounts with neither confirm through their connected Google or GitHub account.
- Removing the last sign-in method is refused, with a row lock on the account to prevent races.
- The WebAuthn Signal API keeps password managers in sync. Browsers that support it hide passkeys that were deleted here (`signalAllAcceptedCredentials`), forget passkeys the server does not recognize at sign-in (`signalUnknownCredential`), and update the displayed account name (`signalCurrentUserDetails`). Other browsers skip these signals.
- Sign-in rotates the session. Sign-out revokes it, including copies of the old cookie.
- Auth responses use `Cache-Control: no-store`. OAuth codes and passkey proofs are filtered from Phoenix parameter logs.

## Verification

From `apps/backend`, run:

```sh
mix test test/phemera/auth_test.exs test/phemera/auth_password_test.exs \
  test/phemera_web/auth_controller_test.exs test/phemera_web/auth_password_controller_test.exs
```

The tests sign real passkey assertions and cover replay, expiry, CSRF, wrong origins, wrong users, and invalid signatures. The password tests cover confirmation, reset, throttling, replaced claims and session revocation.

After you configure Google or GitHub, verify the browser flow:

1. Create an account with only a name and a passkey. Sign out, then sign in with the passkey.
2. Under **Sign-in & security**, connect Google and GitHub. Then sign out and sign in with each.
3. Add a security key, rename it, and remove it. Removing the last sign-in method is refused.
4. Wait ten minutes, then remove a passkey. The browser asks for one of your passkeys, and the removal then completes.
5. Sign up with an email and password, follow the confirmation link from the dev mailbox, then sign out and sign in again. Use **Forgot password?** and check that the old password stops working.
6. Delete the account and verify that guest sharing still works.

Sources: [Assent Google](https://hexdocs.pm/assent/Assent.Strategy.Google.html), [Assent GitHub](https://hexdocs.pm/assent/Assent.Strategy.Github.html), [Authorizing GitHub OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps), [Wax](https://hexdocs.pm/wax_/Wax.html), [mix phx.gen.auth](https://hexdocs.pm/phoenix/mix_phx_gen_auth.html), [argon2_elixir](https://hexdocs.pm/argon2_elixir/Argon2.html), [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106).
