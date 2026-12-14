# Phemera

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Individuals and teams are equally important audiences. The user confirmed this priority during initialization.

Specific team roles, industries, and usage environments remain undecided.

## Product Purpose

Phemera provides browser-based sharing of files and messages between devices and through links.

## Product Principles

The user confirmed these lasting commitments:

- Serve individuals and teams as equally important audiences.
- Keep sharing browser-based.
- Encrypt files and messages by default.
- Keep nearby sharing available without an account.
- Sell everything farther by plan (decided 2026-10-10): saved devices and links with Pro; link page customization, groups, the dashboard and the MCP server with Team.

## Positioning

Encryption by default and account-free nearby sharing are confirmed product commitments. More specific competitive claims remain undecided.

## Operating Context

- Nearby users open the app on devices on the same network and select a recipient.
- Senders can create links for recipients outside the nearby device list.
- Accounts support saved personal devices. Groups support sending to several devices.
- Team features include organization devices and a team panel.
- The app includes transfer history, link history, link activity, and a dashboard.

## Capabilities and Constraints

- Files and messages use encryption in the browser before upload. Encryption is on by default.
- Shared file and message links carry a decryption key in the URL fragment. A recipient needs the full link to decrypt the content.
- Nearby transfers wrap the content key for the recipient device.
- URL shortening is a separate capability. The server can read destination URLs, and short URLs can require a password.
- Expiration does not revoke copies that recipients already saved.
- Large uploads use multipart transfer. Reloading the page starts a new upload rather than resuming the previous upload.

These statements come from the existing code and documentation. They do not establish independent security certification or performance guarantees.

## Brand and Assets

The app and repository documentation use the name Phemera.

`public/brand/` holds the Phemera identity. The mark, Afterimage, is a solid block moving up and to the right, with three copies behind it that fade in the shader blue. The wordmark is drawn lowercase lettering with stencil gaps. The directory also contains horizontal logos and an app icon. The favicon, `favicon.ico`, and `apple-touch-icon.png` are in `public/`. The app header renders the wordmark from `src/components/phemera-wordmark.tsx`, which is generated. The palette is Ink #0A0A0A, Paper #FAFAFA, and one accent, #47A6FF, the `colorMid` of the share backdrop shader. The generator is `.impeccable/brand/variants.mjs`. Run `nub variants.mjs --ship` to regenerate the kit.

## Evidence on Hand

- `../../README.md`: nearby sharing, infrastructure, storage, and upload behavior.
- `src/routes/about.tsx`: existing purpose and positioning copy.
- `src/routes/security.tsx`: encryption behavior, metadata visibility, and security limits.
- `src/components/share-app.tsx`: devices, groups, team access, transfers, and dashboard workflows.
- `src/components/create-link-panel.tsx`: URL, message, and file link creation.
- `index.html`: current product name and browser-sharing description.

Existing comparison copy is not independently verified evidence about competitors. Customer testimonials, adoption figures, and performance benchmarks are not established by this record.

## Open Decisions

- Priority tasks and success measures for individuals and teams.
- Product-specific accessibility requirements and supported languages.
- Approved brand assets and voice.
