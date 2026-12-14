"use client";

// Adapted from @23rd/gooey-color-picker: themed with the app tokens, an
// optional opacity slider, a disabled state and start alignment.

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { useDismiss } from "#/lib/hooks/use-dismiss.ts";
import { cn } from "#/lib/utils.ts";

export interface GooeyColor {
  h: number;
  s: number;
  l: number;
  a: number;
}

export const DEFAULT_COLOR: GooeyColor = { h: 320, s: 90, l: 58, a: 1 };

/** Stroked palette (closed) */
const PALETTE_PATHS = [
  "M12 3.5c3.7 0 6.75 2.85 6.75 6.5 0 1.2-.95 2.2-2.15 2.2h-.35c-.7 0-1.25.55-1.25 1.25V14c0 2.35-1.9 4.25-4.25 4.25S6.5 16.35 6.5 14 8.4 9.75 10.75 9.75h.5",
  "M8.2 8.1a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z",
  "M11.2 6.4a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z",
  "M14.6 6.9a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z",
  "M16.9 9.2a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8Z",
];

/** Close X (open) */
const CLOSE_PATHS = ["M7 7L17 17", "M17 7L7 17"];

const HEX_COLOR = /^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/iu;
const HSLA_COLOR =
  /hsla?\(\s*(?<h>[\d.]+)(?:deg)?[\s,]+(?<s>[\d.]+)%[\s,]+(?<l>[\d.]+)%(?:[\s,/]+(?<a>[\d.]+)%?)?\s*\)/iu;
const HASH_PREFIX = /^#/u;

/** The wheel picks hue and saturation; lightness stays at this value. */
const WHEEL_LIGHTNESS = 55;

const supportsEyeDropper = "EyeDropper" in globalThis;

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

export function isHexColor(value: string) {
  return HEX_COLOR.test(value.trim().replace(HASH_PREFIX, ""));
}

export function toCss(color: GooeyColor) {
  return `hsla(${Math.round(color.h)} ${Math.round(color.s)}% ${Math.round(color.l)}% / ${Number(color.a.toFixed(3))})`;
}

function hueToRgbSegment(h: number, c: number, x: number) {
  if (h < 60) {
    return [c, x, 0];
  }
  if (h < 120) {
    return [x, c, 0];
  }
  if (h < 180) {
    return [0, c, x];
  }
  if (h < 240) {
    return [0, x, c];
  }
  if (h < 300) {
    return [x, 0, c];
  }
  return [c, 0, x];
}

export function hslToRgb(h: number, s: number, l: number) {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  const [r = 0, g = 0, b = 0] = hueToRgbSegment(h, c, x);
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

export function toHex(color: GooeyColor) {
  const { r, g, b } = hslToRgb(color.h, color.s, color.l);
  const rgb = [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
  if (color.a >= 0.999) {
    return `#${rgb}`;
  }
  const a = Math.round(color.a * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${rgb}${a}`;
}

export function rgbToHsl(
  r: number,
  g: number,
  b: number
): Omit<GooeyColor, "a"> {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l: l * 100 };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn: {
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    }
    case gn: {
      h = (bn - rn) / d + 2;
      break;
    }
    default: {
      h = (rn - gn) / d + 4;
    }
  }
  return { h: (h / 6) * 360, s: s * 100, l: l * 100 };
}

export function parseColor(input?: GooeyColor | string): GooeyColor {
  if (!input) {
    return { ...DEFAULT_COLOR };
  }
  if (typeof input !== "string") {
    return {
      h: clamp(input.h, 0, 360),
      s: clamp(input.s, 0, 100),
      l: clamp(input.l, 0, 100),
      a: clamp(input.a, 0, 1),
    };
  }

  const hsla = HSLA_COLOR.exec(input)?.groups;
  if (hsla) {
    const aRaw = hsla.a === undefined ? 1 : Number(hsla.a);
    return {
      h: clamp(Number(hsla.h), 0, 360),
      s: clamp(Number(hsla.s), 0, 100),
      l: clamp(Number(hsla.l), 0, 100),
      a: clamp(aRaw > 1 ? aRaw / 100 : aRaw, 0, 1),
    };
  }

  const hex = input.trim().replace(HASH_PREFIX, "");
  if (isHexColor(hex)) {
    const full =
      hex.length === 3 || hex.length === 4
        ? [...hex].map((c) => c + c).join("")
        : hex;
    const r = Number.parseInt(full.slice(0, 2), 16);
    const g = Number.parseInt(full.slice(2, 4), 16);
    const b = Number.parseInt(full.slice(4, 6), 16);
    const a =
      full.length >= 8 ? Number.parseInt(full.slice(6, 8), 16) / 255 : 1;
    return { ...rgbToHsl(r, g, b), a: clamp(a, 0, 1) };
  }

  return { ...DEFAULT_COLOR };
}

export interface GooeyColorPickerProps {
  value?: GooeyColor | string;
  defaultValue?: GooeyColor | string;
  onChange?: (color: GooeyColor, css: string) => void;
  className?: string;
  /** Accessible name for the trigger */
  label?: string;
  /** Show the opacity slider. Off keeps every color fully opaque. */
  alpha?: boolean;
  disabled?: boolean;
  /** `start` opens the panel from a trigger at the left edge. */
  align?: "center" | "start";
}

/** Minimal typing for the (still non-standard) EyeDropper API. */
interface EyeDropperResult {
  sRGBHex: string;
}
type EyeDropperConstructor = new () => {
  open: (options?: { signal?: AbortSignal }) => Promise<EyeDropperResult>;
};

const spring = {
  type: "spring" as const,
  stiffness: 420,
  damping: 32,
  mass: 0.85,
};

const pathTransition = {
  duration: 0.32,
  ease: [0.22, 1, 0.36, 1] as const,
};

function useControllableColor(
  value: GooeyColorPickerProps["value"],
  defaultValue: GooeyColorPickerProps["defaultValue"],
  onChange: GooeyColorPickerProps["onChange"],
  alpha: boolean
) {
  const [uncontrolled, setUncontrolled] = useState(() =>
    parseColor(defaultValue ?? value)
  );
  const isControlled = value !== undefined;
  const parsed = isControlled ? parseColor(value) : uncontrolled;
  const color = alpha ? parsed : { ...parsed, a: 1 };

  const setColor = useCallback(
    (next: GooeyColor) => {
      const committed = alpha ? next : { ...next, a: 1 };
      if (!isControlled) {
        setUncontrolled(committed);
      }
      onChange?.(committed, toCss(committed));
    },
    [alpha, isControlled, onChange]
  );

  return [color, setColor] as const;
}

/** Follows one pointer from press to release, reporting each position. */
function startDrag(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (clientX: number, clientY: number) => void
) {
  event.preventDefault();
  const target = event.currentTarget;
  target.setPointerCapture(event.pointerId);
  onMove(event.clientX, event.clientY);

  const move = (e: PointerEvent) => {
    onMove(e.clientX, e.clientY);
  };
  const up = (e: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    if (target.hasPointerCapture(e.pointerId)) {
      target.releasePointerCapture(e.pointerId);
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function TriggerIcon({ open }: { open: boolean }) {
  const paths = open ? CLOSE_PATHS : PALETTE_PATHS;

  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.g
          key={open ? "close" : "palette"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
        >
          {paths.map((d, i) => (
            <motion.path
              key={d}
              d={d}
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              exit={{ pathLength: 0, opacity: 0 }}
              transition={{
                ...pathTransition,
                delay: i * 0.04,
              }}
            />
          ))}
        </motion.g>
      </AnimatePresence>
    </svg>
  );
}

/** Minimal pipette / eyedropper glyph. */
function EyeDropperIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3 21 1-1h2.5l8-8" />
      <path d="m13.5 5.5 5 5" />
      <path d="M15 4.5 17.2 2.3a2 2 0 0 1 2.8 0l1.7 1.7a2 2 0 0 1 0 2.8L19.5 9" />
    </svg>
  );
}

export function GooeyColorPicker({
  value,
  defaultValue,
  onChange,
  className,
  label = "Color picker",
  alpha = true,
  disabled = false,
  align = "center",
}: GooeyColorPickerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const alphaRef = useRef<HTMLDivElement>(null);
  const [openState, setOpenState] = useState(false);
  const open = openState && !disabled;
  const [color, setColor] = useControllableColor(
    value,
    defaultValue,
    onChange,
    alpha
  );
  const css = toCss(color);
  const opaque = toCss({ ...color, a: 1 });
  const hex = toHex(color);
  // Null while the field isn't being edited, so it always shows the color.
  const [hexDraft, setHexDraft] = useState<string | null>(null);

  const closePicker = useCallback(() => {
    setOpenState(false);
  }, []);
  useDismiss(open, closePicker, rootRef);

  // Commit a color from any picker surface (wheel, alpha, eyedropper) and keep
  // the code field in sync, even while the input is focused.
  const applyColor = (next: GooeyColor) => {
    setColor(next);
    setHexDraft((draft) => (draft === null ? null : toHex(next)));
  };

  const pickWithEyeDropper = async () => {
    const Ctor = (globalThis as { EyeDropper?: EyeDropperConstructor })
      .EyeDropper;
    if (!Ctor) {
      return;
    }
    try {
      const { sRGBHex } = await new Ctor().open();
      applyColor({ ...parseColor(sRGBHex), a: color.a });
    } catch {
      // The eyedropper was dismissed.
    }
  };

  const commitHex = (raw: string) => {
    if (isHexColor(raw.trim())) {
      setColor(parseColor(raw.startsWith("#") ? raw : `#${raw}`));
    }
    setHexDraft(null);
  };

  const updateWheelFromPointer = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const dist = Math.min(Math.hypot(dx, dy) / (rect.width / 2), 1);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    applyColor({
      ...color,
      h: (angle + 90 + 360) % 360,
      s: clamp(dist * 100, 0, 100),
      l: WHEEL_LIGHTNESS,
    });
  };

  const updateAlphaFromPointer = (clientX: number) => {
    const el = alphaRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    applyColor({
      ...color,
      a: clamp((clientX - rect.left) / rect.width, 0, 1),
    });
  };

  const wheelThumb = {
    x: 50 + Math.sin((color.h * Math.PI) / 180) * color.s * 0.42,
    y: 50 - Math.cos((color.h * Math.PI) / 180) * color.s * 0.42,
  };
  const start = align === "start";

  return (
    <div
      ref={rootRef}
      data-slot="gooey-color-picker"
      data-open={open ? "true" : "false"}
      className={cn(
        "relative inline-flex h-12 items-end select-none",
        start ? "w-12 justify-start" : "w-48 justify-center",
        className
      )}
      // oxlint-disable-next-line shadcn/no-inline-styles -- Theme-independent values the wheel and thumbs read.
      style={{
        "--gcp-color": css,
        "--gcp-opaque": opaque,
        "--gcp-thumb-x": `${wheelThumb.x}%`,
        "--gcp-thumb-y": `${wheelThumb.y}%`,
        "--gcp-alpha": `${color.a * 100}%`,
      }}
    >
      <motion.div
        data-gcp-panel=""
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "border-border bg-popover text-popover-foreground absolute bottom-15 z-10 flex w-48 flex-col items-center overflow-hidden rounded-[6rem_6rem_1.35rem_1.35rem] border p-3 shadow-xl",
          start ? "left-0 origin-[1.5rem_100%]" : "left-1/2 origin-bottom"
        )}
        style={start ? undefined : { x: "-50%" }}
        initial={false}
        animate={
          open
            ? {
                opacity: 1,
                scaleX: 1,
                scaleY: 1,
                y: 0,
                filter: "blur(0px)",
                pointerEvents: "auto" as const,
              }
            : {
                opacity: 0,
                scaleX: 0.22,
                scaleY: 0.14,
                y: 12,
                filter: "blur(12px)",
                pointerEvents: "none" as const,
              }
        }
        transition={{
          ...spring,
          filter: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
          opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
        }}
      >
        <div
          ref={wheelRef}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The wheel sets hue and saturation together; a native range input holds one value.
          role="slider"
          tabIndex={open ? 0 : -1}
          aria-label="Color"
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(color.h)}
          aria-valuetext={`hue ${Math.round(color.h)}, saturation ${Math.round(color.s)}`}
          className="gooey-hue-wheel focus-visible:ring-ring focus-visible:ring-offset-popover relative size-40 shrink-0 touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          onPointerDown={(event) => startDrag(event, updateWheelFromPointer)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              applyColor({ ...color, h: (color.h + 350) % 360 });
            }
            if (event.key === "ArrowRight") {
              event.preventDefault();
              applyColor({ ...color, h: (color.h + 10) % 360 });
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              applyColor({ ...color, s: clamp(color.s + 5, 0, 100) });
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              applyColor({ ...color, s: clamp(color.s - 5, 0, 100) });
            }
          }}
        >
          <span className="pointer-events-none absolute top-(--gcp-thumb-y) left-(--gcp-thumb-x) size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-(--gcp-opaque) shadow-sm" />
        </div>

        {alpha ? (
          <div
            ref={alphaRef}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Custom track drawn over the color it fades.
            role="slider"
            tabIndex={open ? 0 : -1}
            aria-label="Opacity"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(color.a * 100)}
            className="ring-border focus-visible:ring-ring focus-visible:ring-offset-popover relative mt-3 h-9 w-full shrink-0 touch-none overflow-hidden rounded-xl bg-linear-to-r from-transparent to-(--gcp-opaque) ring-1 outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
            onPointerDown={(event) =>
              startDrag(event, (clientX) => updateAlphaFromPointer(clientX))
            }
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                event.preventDefault();
                applyColor({ ...color, a: clamp(color.a + 0.05, 0, 1) });
              }
              if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                event.preventDefault();
                applyColor({ ...color, a: clamp(color.a - 0.05, 0, 1) });
              }
            }}
          >
            <span className="pointer-events-none absolute top-1/2 left-(--gcp-alpha) size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-(--gcp-color) shadow-sm" />
          </div>
        ) : null}

        <div className="bg-muted ring-border mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 ring-1">
          <span
            className="ring-border size-3.5 shrink-0 rounded-full bg-(--gcp-color) ring-1"
            aria-hidden="true"
          />
          <input
            type="text"
            spellCheck={false}
            aria-label="Hex color"
            tabIndex={open ? 0 : -1}
            value={hexDraft ?? hex}
            onFocus={() => setHexDraft(hex)}
            onChange={(event) => setHexDraft(event.target.value)}
            onBlur={(event) => commitHex(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                // Discard the edit; the picker stays open.
                event.stopPropagation();
                setHexDraft(hex);
                event.currentTarget.blur();
              }
            }}
            className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent font-mono text-sm outline-none"
          />
          {supportsEyeDropper ? (
            <button
              type="button"
              aria-label="Pick color from screen"
              tabIndex={open ? 0 : -1}
              onClick={() => void pickWithEyeDropper()}
              className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring -mr-1 flex size-6 shrink-0 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2"
            >
              <EyeDropperIcon />
            </button>
          ) : null}
        </div>
      </motion.div>

      <motion.button
        type="button"
        aria-label={open ? "Close color picker" : label}
        aria-expanded={open}
        aria-haspopup="dialog"
        disabled={disabled}
        className="bg-primary text-primary-foreground dark:bg-popover dark:text-popover-foreground focus-visible:ring-ring focus-visible:ring-offset-background relative z-20 flex size-12 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        whileTap={{ scale: 0.94 }}
        transition={spring}
        onClick={() => setOpenState((current) => !current)}
      >
        <TriggerIcon open={open} />
      </motion.button>
    </div>
  );
}
