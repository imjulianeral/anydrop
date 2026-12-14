# Email

Phemera sends team invitations, email confirmations and password reset links through [Cloudflare Email Sending](https://developers.cloudflare.com/email-sending/). Alchemy provisions it with the rest of the stack.

The team panel always shows each invitation link as well. If an email is late or lands in spam, the owner can copy the link and send it another way.

## How a message travels

1. The backend builds the message and hands it to `Phemera.Mailer.CloudflareAdapter`.
2. The adapter posts it as JSON to the Api Worker's `/internal/mail` route, with the shared `MAIL_SECRET` as a bearer token. HTTPS certificates are verified.
3. The Worker checks the secret in constant time, validates the message, and sends it with its `send_email` binding. The sender is always `Phemera <no-reply@mail.phemera.link>`; the binding refuses any other address.

The backend never holds Cloudflare credentials, and `/internal/mail` is never forwarded to the backend.

## Infrastructure (Alchemy)

- `infra/email.ts` declares the `send_email` binding (`Cloudflare.Email.SendEmail`) and the sender address.
- `alchemy.run.ts` registers `mail.phemera.link` with `Cloudflare.Email.SendingSubdomain` on deploys. Cloudflare adds the DKIM, SPF and return-path records to the `phemera.link` zone itself.
- `infra/ElixirBackend.ts` passes `MAIL_ENDPOINT`, `MAIL_FROM` and `MAIL_SECRET` to the backend container.

Cloudflare Email Sending must be available on the account. Without it, sends fail and invitations only show as links in the team panel.

## Setup

Set the shared secret once in the root `.env` (and in the deploy environment):

```sh
MAIL_SECRET=$(openssl rand -hex 32)
```

The Worker reads it as a secret binding; the backend container receives it as a redacted value.

## Local development

Under `alchemy dev`, the `send_email` binding writes each message to `.alchemy/local/email` as an `.eml` file instead of delivering it. To send real mail from the dev loop, pipe the binding through `Alchemy.remote()` in `infra/email.ts`.

A backend run on its own (`mix phx.server`) keeps mail in memory. Open `http://localhost:4000/dev/mailbox` (the Phoenix port) to read it.

## Checking delivery

From the running backend container:

```sh
bin/phemera eval 'Phemera.Release.send_test_email("you@example.com")'
```

Without `MAIL_ENDPOINT` and `MAIL_SECRET`, invitations are written to the backend log instead of being sent.
