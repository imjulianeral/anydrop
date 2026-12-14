# ADR 0006: Saved devices and presence

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

Devices are anonymous until their owner saves them to an account. These records cover who can see and save which devices.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/web/src/components/account-devices.tsx`

- **`AccountDevicesProvider`**: * * Saved devices for the signed-in account. Recognition happens here: once * someone signs in, the server says whether this browser's device is already * theirs. Nothing is saved automatically, so signing in on a friend's device * leaves it alone.
- **`const [loadedFor, setLoadedFor] = useState<string | null>(null);`**: Which account the state above belongs to, so a sign-out or account switch never shows the previous person's devices.

### `apps/web/src/components/app-session.tsx`

- **`mergePeers`**: Presence events don't say how this device reaches the peer, so keep the relation from the last peer list.
- **`rememberDevice`**: The server's name wins: a saved device uses the name its owner chose.

### `apps/web/src/components/device-claim-notice.tsx`

- **`DeviceClaimIsland`**: * * Puts a pending request on the island, asking this device to confirm when a * nearby account wants to save it. Accepting doesn't sign anyone in here; it * only adds the device to that person's saved devices.

### `apps/web/src/components/devices-panel.tsx`

- **`DevicesPanel`**: * * Save the devices you own. Saved devices reach each other from any network; * everything else is only visible on the same network. Guests see the same * panel with every option locked behind an account.
- **`saveThisFirst`**: Only a saved device can save others (unknown while loading, so not yet).

### `apps/web/src/components/share-app.tsx`

- **`organization: boolean;`**: * * Enterprise accounts see everyone else's devices as their organization; * everyone else sees the devices on their network.

### `apps/backend/lib/phemera/accounts.ex`

- **`params = if device.user_id, do: Map.delete(params, "display_name"), e…`**: A saved device keeps the name its owner chose; renames go through the account.
- **`requested_name = if device.user_id, do: nil, else: present(Map.get(pa…`**: The owner's saved name wins over whatever this browser remembers.

### `apps/backend/lib/phemera/dashboard.ex`

- **`own_device_ids`**: The current device counts toward the account unless it belongs to someone else: signing in on a friend's device shouldn't pull in their links.

### `apps/backend/lib/phemera/device_ownership.ex`

- **`clear_pending`**: One live request per device. A newer request from the same account replaces its own; another account has to wait for the first to be answered or expire.

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
