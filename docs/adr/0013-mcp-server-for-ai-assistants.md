# ADR 0013: MCP server for AI assistants

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

`/mcp` exposes a Model Context Protocol server so AI assistants can act as devices. These records cover its authentication and protocol choices.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/components/assistant-access.tsx`

- **`AssistantAccess`**: * * Connects an AI assistant through the MCP server. Creating access makes a * device for the assistant, saved to the account, and shows its token once. * Removing that device under "Saved to your account" ends the access.

### `apps/backend/lib/phemera_web/mcp.ex`

- **`@versions ["2025-11-25", "2025-06-18", "2025-03-26"]`**: Newest first; an unknown requested version gets the newest.
- **`check_origin`**: Browsers on other sites must not reach the server (DNS rebinding); MCP clients send no Origin at all.
- **`authenticate`**: A network that keeps sending wrong tokens is turned away before the token is even looked up.
- **`check_plan`**: The device's plan is its owner's, so a token from a device that isn't saved to an account never gets in.
- **`keep_present`**: While an assistant uses the server, its device counts as online on the network it calls from, so nearby browsers can see it and send to it.
- **`message`**: Plug.Parsers puts a JSON array body under "_json"; batches were dropped from the protocol in 2025-06-18.
- **`tool_result`**: Structured for clients that read it, mirrored as text for those that don't.

### `apps/backend/lib/phemera_web/mcp/tools.ex`

- **`file_content`**: Images as images and readable text as text, so the model can use them directly; anything else as an embedded binary resource.
- **`short_url`**: The recipient page, on the link's team domain when it has one. Encrypted drops also need the key the sender's browser appended after #, which the server never sees. An expired link keeps a main-site URL.

### `apps/backend/lib/phemera/device_ownership.ex`

- **`{:ok, token, device} =`**: Its own "network" until it first calls, so it is nearby to no one.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
