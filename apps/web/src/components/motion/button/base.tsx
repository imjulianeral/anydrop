"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { HTMLMotionProps } from "motion/react";
import { useCallback, useRef, useState } from "react";
import type { MouseEvent, PointerEvent, ReactNode, Ref } from "react";

import { EASE_OUT, SPRING_PRESS } from "#/lib/ease.ts";
import { useSound } from "#/lib/sound.tsx";
import { pressSound } from "#/lib/sounds/press.ts";
import { cn } from "#/lib/utils.ts";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "outline";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends Omit<
  HTMLMotionProps<"button">,
  "children"
> {
  /** Visual style: filled, card, ghost or outline. Default: "primary" */
  variant?: ButtonVariant;
  /** Height and padding; "icon" is a square icon-only button. Default: "md" */
  size?: ButtonSize;
  /** Scale while pressed. Default 0.97: subtle, so the press reads as feedback, not a squash. */
  pressScale?: number;
  /** Spawn a Material-style ripple from the press point. On by default. */
  ripple?: boolean;
  /** Play a soft press sound. Off by default; a `SoundProvider` can mute it app-wide. */
  sound?: boolean;
  children?: ReactNode;
}

export interface ButtonLinkProps extends Omit<
  HTMLMotionProps<"a">,
  "children"
> {
  /** Visual style: filled, card, ghost or outline. Default: "primary" */
  variant?: ButtonVariant;
  /** Height and padding; "icon" is a square icon-only link. Default: "md" */
  size?: ButtonSize;
  /** Scale while pressed. Default 0.97. */
  pressScale?: number;
  /** Spawn a Material-style ripple from the press point. On by default. */
  ripple?: boolean;
  children?: ReactNode;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
  size: number;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: "border border-border bg-card text-foreground hover:border-border",
  ghost: "text-muted-foreground hover:text-foreground hover:bg-muted/60",
  outline:
    "border border-border bg-transparent text-foreground hover:bg-muted/60",
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-full",
  md: "h-10 px-5 text-sm gap-2 rounded-full",
  lg: "h-12 px-6 text-base gap-2 rounded-full",
  icon: "h-8 w-8 rounded-full",
};

const useRipple = (enabled: boolean) => {
  const reduce = useReducedMotion();
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const nextId = useRef(0);
  const active = enabled && !reduce;

  const spawn = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (!active) {
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const id = nextId.current;
      nextId.current += 1;
      setRipples((prev) => [
        ...prev,
        {
          id,
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
          size,
        },
      ]);
    },
    [active]
  );

  const layer = active ? (
    <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      <AnimatePresence>
        {ripples.map((ripple) => (
          <motion.span
            key={ripple.id}
            animate={{ scale: 1, opacity: 0 }}
            className="absolute top-(--ripple-y) left-(--ripple-x) size-(--ripple-size) rounded-full bg-current"
            exit={{ opacity: 0 }}
            initial={{ scale: 0.05, opacity: 0.3 }}
            style={{
              "--ripple-x": `${ripple.x}px`,
              "--ripple-y": `${ripple.y}px`,
              "--ripple-size": `${ripple.size}px`,
              x: "-50%",
              y: "-50%",
            }}
            transition={{ duration: 0.8, ease: EASE_OUT }}
            onAnimationComplete={() => {
              setRipples((prev) =>
                prev.filter((item) => item.id !== ripple.id)
              );
            }}
          />
        ))}
      </AnimatePresence>
    </span>
  ) : null;

  return { spawn, layer, clip: active };
};

export function Button({
  variant = "primary",
  size = "md",
  pressScale = 0.97,
  ripple = true,
  sound = false,
  className,
  children,
  onPointerDown,
  onClick,
  ref,
  ...rest
}: ButtonProps & { ref?: Ref<HTMLButtonElement> }) {
  const reduce = useReducedMotion();
  const { spawn, layer, clip } = useRipple(ripple);
  const play = useSound(pressSound, { enabled: sound });

  return (
    // Hover changes colour only: a hover scale blurs the label, and buttons
    // are hovered far too often for movement to earn its place.
    <motion.button
      ref={ref}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center font-medium select-none",
        "transition-colors",
        "disabled:pointer-events-none disabled:opacity-50",
        clip && "relative overflow-hidden",
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        className
      )}
      transition={SPRING_PRESS}
      type="button"
      whileTap={reduce ? undefined : { scale: pressScale }}
      {...rest}
      onPointerDown={(event) => {
        play();
        spawn(event);
        onPointerDown?.(event);
      }}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        // `detail` is 0 for a click the keyboard made; a pointer press already sounded.
        if (event.detail === 0) {
          play();
        }
        onClick?.(event);
      }}
    >
      {layer}
      {children}
    </motion.button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  pressScale = 0.97,
  ripple = true,
  className,
  children,
  onPointerDown,
  ref,
  ...rest
}: ButtonLinkProps & { ref?: Ref<HTMLAnchorElement> }) {
  const reduce = useReducedMotion();
  const { spawn, layer, clip } = useRipple(ripple);

  return (
    <motion.a
      ref={ref}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center font-medium select-none",
        "transition-colors",
        clip && "relative overflow-hidden",
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        className
      )}
      transition={SPRING_PRESS}
      whileTap={reduce ? undefined : { scale: pressScale }}
      {...rest}
      onPointerDown={(event) => {
        spawn(event);
        onPointerDown?.(event);
      }}
    >
      {layer}
      {children}
    </motion.a>
  );
}
