# ADR 0017: Interaction and visual design conventions

- Status: Accepted
- Date: 2026-11-24
- Origin: moved out of code comments during the comment sweep ([ADR 0001](0001-no-code-comments.md))

## Context

The web app and backoffice share motion, hover, dismissal and colour conventions that are easy to break by "simplifying" a handler or a class list. These records explain the non-obvious ones.

## Decisions

Each entry names the file and the code it applies to, so it stays findable as line numbers change.

### `apps/backoffice/src/components/accounts/accounts.tsx`

- **`key={query.q}`**: A filter link from elsewhere starts the field over.

### `apps/backoffice/src/components/overview/charts.tsx`

- **`seriesColors`**: * * Series colours, from the colorblind-checked sets in styles.css. A number's * card and its chart share one, so the page reads without a legend lookup.
- **`SeriesLegend`**: * Names each colour in a chart, so identity never rests on hue alone.

### `apps/backoffice/src/components/plan-badge.tsx`

- **`planColors`**: * * One hue per plan, the same in every chart, list and table. Free stays * neutral so the paid plans are the ones that stand out.

### `apps/backoffice/src/lib/format.ts`

- **`formatBytes`**: * Decimal units, like the plan limits: 1 GB is 1,000,000,000 bytes.

### `apps/backoffice/src/lib/hooks/use-hover-capable.ts`

- **`useHoverCapable`**: * * Returns true only on devices that have a true hover (mouse / trackpad). * Touch devices fire phantom `:hover` on tap that sticks until tap-elsewhere * — gate hover-only effects (scale lifts, magnetic pulls) behind this.

### `apps/backoffice/src/lib/hooks/use-hydrated.ts`

- **`useHydrated`**: * * False while rendering on a server or hydrating, true afterwards. Replaces a * `mounted` flag set in an effect, which costs an extra render.

### `apps/backoffice/src/main.tsx`

- **`if (rootElement instanceof HTMLElement && !rootElement.innerHTML)`**: An empty root. Anything else is a page the app already mounted (a re-run module in development).
- **`scriptProps={{ type: "application/json" }}`**: Client-only render: next-themes' inline script never executes, and public/theme-init.js already prevents the theme flash. A data-block type keeps React from warning about the script tag.

### `apps/web/src/components/account/email-forms.tsx`

- **`PasswordInput`**: * * A password field with a lock, and an eye to show what was typed. A `new` * password also gets a strength meter, and is flagged as too short only once * the field is left, never mid-typing.

### `apps/web/src/components/device-orb-shader.tsx`

- **`DeviceOrbShader`**: * * A device's pattern inside its orb. It holds still until the orb is * `active` (hovered, focused, selected or open): every orb is its own WebGL * context, and a row of them animating at once kept the GPU and main thread * busy on every frame.

### `apps/web/src/components/link-page-preview.tsx`

- **`DeviceFrame`**: * * The preview route at the device's full viewport size, scaled down as a * whole so its breakpoints and height queries match a real screen. One frame * serves both devices; switching only resizes it.

### `apps/web/src/components/link-qr-code.tsx`

- **`AFTERIMAGE`**: * * The Afterimage behind the code, as in the brand mark: three blue copies * stepping down and to the left, nearest first, at the mark's own opacities.
- **`LinkQrCode`**: * * A scannable QR code for a link page: Ink on Paper, square like the mark, with * PNG and SVG downloads for print and slides. The downloads carry the code * alone; the Afterimage stays on screen.
- **`pixels`**: Whole pixels per module, or rows render at uneven weights.

### `apps/web/src/components/pulse-dot.tsx`

- **`RING_DELAYS`**: Evenly staggered across the 2.4s `animate-sonar` cycle, so a new ripple launches before the previous one has faded out.

### `apps/web/src/lib/billing.ts`

- **`formatStorage`**: * Decimal units, as storage is sold: 2.5 TB, 100 GB.

### `apps/web/src/components/dashboard/dashboard-panel.tsx`

- **`useAfterFirstPaint`**: * * False for the first paint, then true once the browser is idle. The panels * below the first chart row render then, as an interruptible transition: * mounting all of them at once blocked the dashboard's opening animation.

### `apps/web/src/components/devices-panel.tsx`

- **`LockedButton`**: * * A control guests can see but not use. Hovering, focusing or tapping it * explains why, and activating it opens account creation. It stays focusable * (`aria-disabled`, not `disabled`) so keyboard and pointer users both reach * the explanation.

### `apps/web/src/lib/animated-favicon.ts`

- **`INK`**: Plays the Afterimage favicon loop in every browser. SVG favicons only animate in Firefox, so this swaps pre-rendered still frames into the icon link.

### `apps/web/src/lib/dashboard.ts`

- **`date: new Date(`${day}T12:00:00Z`)`**: Noon UTC stays on the same calendar day in every viewer's time zone, since the chart axis formats dates locally.

### `apps/web/src/lib/goo-bridge.ts`

- **`REACH`**: * A shrinking vector neck replaces a per-frame blur over the whole menu.

### `apps/web/src/lib/hooks/use-dismiss.ts`

- **`DismissBehavior`**: * * What the dismissing gesture does to the control it landed on. * * `"pass-through"` is the platform norm (native popover light-dismiss): the * tap closes the overlay _and_ activates whatever was under it. Use * `"consume"` where the open overlay sits over or beside controls that would * be costly to trigger by accident — the dismissal then swallows the * activation too, so the gesture only closes.
- **`openScopes`**: * * What every currently open dismiss scope counts as inside itself. A consumed * dismissal reads this to tell a stray gesture from one that belongs to an * overlay in front of it: overlays have no shared z-order to consult, but the * one the gesture landed in has said as much by registering it.
- **`consumeActivation`**: preventDefault on pointerdown does not suppress the click that follows, so consuming a gesture means swallowing that click itself. The swallower deliberately outlives the effect that installed it — the dismissal it belongs to has already unmounted or re-rendered by the time the click lands. It releases on that click, or on the next gesture if the pointer is dragged away and no click ever arrives, so it can never eat a later one. A keydown releases it too: a gesture that ends with neither a click nor a cancel would otherwise leave it armed, and the click Enter synthesizes on some focused control is not the one this dismissal was owed.
- **`useDismiss`**: * * Close an open overlay on Escape or a pointerdown outside `ref`. Pass `null` * for `ref` when what counts as inside isn't one element, and say so with * `ignore` instead. * * The pointerdown listener is capture-phase: a bubble-phase one is blinded by * any handler in between that stops propagation, and an overlay cannot know * what it is layered over. `onDismiss` and `ignore` must be stable (wrap in * useCallback) so the listeners aren't re-bound every render while open.
- **`if (behavior === "consume" && !claimedByAnotherScope(inside, target))`**: Outside this overlay, but inside one that is also open: the gesture is that overlay's to answer, and swallowing its click from behind would cost the user the control they actually aimed at.

### `apps/web/src/lib/hooks/use-hover-gesture.ts`

- **`useHoverGesture`**: * * Pairs a surface's enter with its leave, per pointer. * * `isHoveringPointer` answers the question the _enter_ asks — is this pointer * resting on the surface or pressing it — and both boundary cases go wrong if * the leave is asked the same question again: * * - A pen with no hover never rests. It arrives in contact, taps, and the spec * then requires its boundary events after `pointerup`, so the leave carries * `buttons: 0` and reads as a mouse gliding off. Hover teardown then undid * the tap — the panel the pen had just opened closed under it. * - A mouse pressed on the surface and dragged off leaves with `buttons: 1`. * Skipping teardown there strands the surface open: the release happens * outside, and no second leave ever comes. * * So the state a hover holds is released by the pointer that took it, whatever * the buttons say at the boundary, and a pointer that arrived in contact never * took it in the first place. Contact is the exception tracked here, not * hover: a leave from a pointer this surface never saw enter — mounted under * the cursor, say — still counts, since the alternative is state with no way * out.

### `apps/web/src/lib/hooks/use-tap-gesture.ts`

- **`useTapGesture`**: * * The pointer gesture behind a click, recorded where the click cannot report * it. A `click` carries no `pointerType` in the engines that matter, so the * `pointerdown` before it is the only thing that says which input activated * the control — and whether one did at all, since keyboard activation * synthesizes a click with no pointer behind it. * * State goes in with the record because a click reports that no better: a * browser that focuses a control on contact can open the very panel the tap * was meant to open, and reading "is it open" at click time then undoes it. * What the gesture started against is what it acts on. * * The record is spent by one click and dropped by everything else, because a * record that outlives its gesture is worse than none: * * - A scroll or an OS gesture takes the touch away — `pointercancel`, no click * ever — and the finger would sit in the record until some later click. * - That later click is often `Enter` on a keyboard, which arrives with no * pointerdown of its own and would inherit the abandoned finger. A keydown * is the start of a keyboard activation and never part of a tap, so it drops * the record too. * * Both ends have to be wired by the surface: `drop` on `onPointerCancel` and * on `onKeyDown`.

### `apps/web/src/lib/island.ts`

- **`IslandActivity`**: * * Something that wants the island. Only the highest priority activity shows; * the others wait underneath it and come back when it leaves.
- **`ISLAND_PRIORITY`**: * Highest first: a passing notice covers everything, then asks, then work.

### `apps/web/src/lib/presence-gate.tsx`

- **`isPresent: boolean;`**: * * False from the render that starts the exit animation onward. An overlay * kept in the tree by `AnimatePresence` is still the topmost thing on the * page, so anything it decides from `open` alone stays true for the whole * exit — this is the boolean that already knows the overlay is leaving.
- **`gate:`**: * * Spread onto every layer that takes pointer events while the overlay is * open. Interaction releases in the same commit that starts the exit while * the visual exit keeps playing: pointer events stop landing, and `inert` * drops the subtree from focus order, from tab order and from the * accessibility tree — an exiting dialog is not a dialog you can still type * into. A layer that never takes pointer events (a wrapper that only centres * the panel) takes `inert={!isPresent}` alone, so its own * `pointer-events-none` is not overwritten.
- **`PresenceGate`**: * * Reads the presence of the subtree it renders and hands it down. * * `useIsPresent` only answers inside the `AnimatePresence` subtree, and the * components that own an overlay render the `AnimatePresence` themselves, so * the boolean has to be read one component further down: this is that * component, and the render prop is how it reaches the layers.

### `apps/web/src/lib/radial-slots.ts`

- **`actionSlots`**: * * Offsets from the device's center for each action, in `positions` order. * Top actions sit above the device and the rest fan out below it. Near the * viewport edge that layout would clip, so every action moves onto one arc * facing the middle of the screen instead, top actions highest. Either way * neighbours stay at least `itemSize + ACTION_GAP` apart.

### `apps/web/src/lib/share-shaders.ts`

- **`BACKDROP_MAX_SCALE`**: * Canvas pixels per CSS pixel beyond which the pattern looks no sharper.
- **`BACKDROP_MAX_PIXELS`**: * A 1440p screen at full resolution; larger screens are scaled up from it.
- **`backdropPixelBudget`**: * * How many pixels the page backdrop renders for a viewport. The pattern's * thin lines turn blocky when a small canvas is stretched over a large * screen, so the budget follows the viewport: every screen pixel on ordinary * displays, and at most 1.5 canvas pixels per CSS pixel on dense ones, where * more only costs frames.

### `apps/web/src/lib/touch.ts`

- **`TOUCH_GESTURE_CONTENT_CLASS`**: * * The same opt-out for a gesture surface that wraps content the consumer owns: * a scroller, a context-menu trigger, a sheet header, a list row. Selection is * suppressed only where the platform runs its own press gestures — a coarse * pointer — so a mouse user can still select and copy that content. If the * gesture itself would paint a selection under the cursor, add `select-none` * for the duration of the gesture rather than reaching for * `TOUCH_GESTURE_CLASS`. * * `pointer: coarse` describes the _primary_ pointer and nothing else, so a * hybrid machine reads it wrong in both directions: a tablet with a mouse * plugged in keeps touch as primary and loses mouse selection, and a laptop * with a touchscreen keeps the mouse as primary and leaves selection live * under a finger. No media query can answer per interaction — the query is * about the device, and the question is about the gesture in progress. The * default stays here because it is right on the machines that are one thing or * the other, and losing a selection is a nuisance; where the miss costs a * _gesture_ instead, the surface pairs it with `holdSelection` on the press.
- **`holdSelection`**: * * Suppress selection on `element` for as long as a gesture is running on it, * whatever the primary pointer of the machine happens to be. Returns the * release. Inline, so it wins over the class above and is gone again the * moment the gesture ends. * * For the press gestures a native selection would otherwise steal — a * long-press that opens a menu. Elsewhere prefer the classes: a surface that * takes selection away for the whole session is a surface whose text nobody * can copy.
- **`capturePointer`**: * * Pointer capture, best effort. WebKit throws `NotFoundError` when the pointer * is already gone by the time the handler runs — routine on iOS, where the * system can claim the touch first — and an uncaught throw takes the rest of * the handler, the gesture included, down with it. Touch pointers carry * implicit capture anyway, so losing it is never fatal.
- **`isHoveringPointer`**: * * Whether this event came from a pointer that is _hovering_: not a touch, and * not currently pressed. Which input the user is holding right now is not * something a device capability can answer — a touchscreen laptop hovers and * taps, and iPadOS reports a fine hovering pointer for a finger — so both * paths stay live and each handler branches on the event it was given. * * A pen resting on the glass is making contact, not hovering: `buttons` is the * tell, and it sends a pen tap down the same route a finger takes. * * This answers what an _enter_ asks. A leave is the other half of a pair and * has to be read against the enter that started it — `useHoverGesture` in * `lib/hooks/use-hover-gesture` does that, and hover surfaces should use it * rather than asking this question twice.

### `apps/web/src/main.tsx`

- **`mountable`**: An empty root, or the build's pre-rendered page. Anything else is a page the app already mounted (a re-run module in development).

## Consequences

Changing any of the code above means revisiting the matching decision here. If a decision no longer holds, amend this ADR in the same change, or supersede it with a new one.
