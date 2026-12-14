# MCP server

The backend serves a [Model Context Protocol](https://modelcontextprotocol.io) server at `/mcp` on the API origin, so AI assistants such as Claude Code can create short links, read link analytics, and send messages and files to your devices.

## Connecting

The MCP server comes with the Team plan and larger ones. An assistant connects as a device of its own, saved to your account:

1. Sign in on an account whose plan includes it, and open **Your devices** in the dock.
2. Under **AI assistants**, name the assistant and choose **Create access**.
3. Copy the command it shows and run it. For Claude Code it looks like this:

   ```sh
   claude mcp add --transport http phemera "$API/mcp" \
     --header "Authorization: Bearer <token>"
   ```

The token is shown once; the server keeps only a digest of it. Treat it like a password: anyone holding it can act as that device. To end an assistant's access, remove its device under **Saved to your account**. Its token then belongs to a device with no plan, which the server refuses.

Every tool acts as that one device, with the plan of the account it is saved to.

## Access and limits

- **Plan:** the device has to be saved to an account whose plan includes the MCP server (`Phemera.Plans`, feature `mcp`). A token from a device that isn't saved to an account, or whose account is below Team, gets `403` with `code: "plan_required"`. Anonymous devices made with `POST /api/v1/sessions` can no longer use the server.
- **Wrong tokens:** counted per network. After 20 in 15 minutes, requests from that network get `429` before any token is looked up.
- **Request rate:** 120 requests a minute per device, then `429` with `Retry-After`.
- **Creating access:** 10 assistant devices an hour per account, through `POST /auth/devices/assistants`, which needs the account session and CSRF token like every account change.
- **Caching:** every response carries `Cache-Control: no-store`.
- **Browsers:** requests with an `Origin` outside the CORS allow-list are refused, which stops other sites from reaching the server through a visitor's browser.

## Tools

| Tool | What it does |
| --- | --- |
| `create_short_link` | Shortens an http(s) URL. Takes an expiry (`1h`–`7d` or `never`), an open limit and a password. Unsafe URLs are refused, as in the app. |
| `list_short_links` | The device's live links with opens, downloads and expiry. Can filter by kind. |
| `get_link_stats` | One link's lifetime counts plus human opens, unique visitors and top sources, countries, devices, OSes and campaigns over 7–365 days. |
| `get_dashboard` | The device's dashboard numbers: totals against the period before, the audience summary, top links and the busiest UTC hours. |
| `delete_short_link` | Deletes a link immediately. |
| `list_devices` | Devices the assistant can send to right now, and whether each can receive. |
| `send_message` | Sends up to 64 KiB of text to a device, with the same expiry and open limits as the app. |
| `send_file` | Sends a file of up to 10 MiB, given as base64. It is screened like any upload. |
| `list_inbox` | Unexpired messages and files other devices sent to the assistant. |
| `read_message` | Decrypts a message. Counts as one open. |
| `read_file` | Decrypts a file and returns it as an image, text or embedded resource. Counts as one download. |

Public message and file links are encrypted in the browser, and their keys never reach the server. The tools can list and measure them but can't create or read them. Their `short_url` is the page without the `#key`, so it doesn't open the content.

## Sending between devices

The assistant's device works like any other device. Using the server keeps it online on the network the client calls from, so browsers on that network see it as a nearby device. If it is saved to an account, the account's and teammates' devices see it from anywhere. Messages and files go through the normal transfer flow, with the same limits, moderation and live delivery.

The difference is the encryption keys. A browser keeps its private key, so transfers between browsers are end to end. The assistant's device gets a P-256 key pair the first time it uses the device tools (`Phemera.DeviceKeys`), and the server keeps the private key, encrypted with a key derived from `secret_key_base`. With it, the server encrypts what the assistant sends and decrypts what it receives (`Phemera.DeviceCrypto`, a port of `apps/web/src/lib/secret-crypto.ts`). **The server sees the plaintext of anything sent to or from an assistant device.** The Security page says so too.

Two safeguards:

- The server only creates a key pair for a device with no public key. A browser device's token can still send, but it can never receive through the server, and its key is never replaced.
- Fixtures sealed by each implementation and opened by the other (`test/phemera/device_crypto_test.exs` and `apps/web/src/lib/server-sealed.test.ts`) keep the two formats in step.

Rotating `secret_key_base` makes stored assistant keys unreadable. Those devices can still send, but reading fails with a clear error until the assistant is connected with a new device.

## Protocol

`PhemeraWeb.MCP` implements Streamable HTTP without sessions. Each JSON-RPC request is a `POST` answered with one JSON response. Notifications get `202`, and `GET` gets `405` because the server never pushes messages. It supports protocol versions `2025-11-25`, `2025-06-18` and `2025-03-26`. Requests from a browser `Origin` outside the CORS allow-list are refused. Tool failures, such as an invalid URL, come back as results with `isError: true` so the model can correct itself.

Claude's remote connectors on claude.ai need OAuth, which the server doesn't offer yet. Until it does, connect with a client that can send a bearer header, such as Claude Code.
