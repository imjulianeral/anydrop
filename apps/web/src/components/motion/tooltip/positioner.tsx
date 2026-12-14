"use client";

import { useIsPresent } from "motion/react";
import { useCallback, useState } from "react";
import type { ReactNode, Ref } from "react";

import { useTooltipPosition } from "./use-position";
import type { TooltipSide } from "./use-position";

type PositionProps = Parameters<typeof useTooltipPosition>[0];

/** Readiness lives with the mounted overlay, not a trigger ref's attach/detach cycle. */
export function TooltipPositioner({
  children,
  ...position
}: Omit<PositionProps, "open" | "onPosition"> & {
  children: (ready: boolean, present: boolean, side: TooltipSide) => ReactNode;
}) {
  const present = useIsPresent();
  const [ready, setReady] = useState(false);
  const [side, setSide] = useState<TooltipSide>(position.side);
  const onPosition = useCallback((placed: TooltipSide) => {
    setReady(true);
    setSide(placed);
  }, []);
  useTooltipPosition({ ...position, open: present, onPosition });
  return (
    <span
      ref={position.floatingRef}
      inert={!present}
      aria-hidden={!present || undefined}
      className="pointer-events-none invisible fixed top-0 left-0 z-[9999] w-max max-w-[calc(100vw-16px)]"
    >
      {children(ready, present, side)}
    </span>
  );
}

// Each arrow is a 12px box whose base sits on the surface's inner border edge,
// so its fill covers the border beneath it and only the two outer edges stroke.
const ARROW: Record<TooltipSide, { path: string; className: string }> = {
  top: { path: "M0 6L6 12L12 6", className: "top-[calc(100%-6px)]" },
  bottom: { path: "M0 6L6 0L12 6", className: "bottom-[calc(100%-6px)]" },
  left: { path: "M6 0L12 6L6 12", className: "left-[calc(100%-6px)]" },
  right: { path: "M6 0L0 6L6 12", className: "right-[calc(100%-6px)]" },
};

export function TooltipArrow({
  side,
  ref,
}: {
  side: TooltipSide;
  ref: Ref<SVGSVGElement>;
}) {
  const { path, className } = ARROW[side];
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 12 12"
      className={`pointer-events-none absolute overflow-visible ${className}`}
    >
      {/* Redrawn to fit the surface's edge once placed (see arrowShape). */}
      <path
        data-arrow-fill=""
        d={`${path}Z`}
        className="[fill:var(--tooltip-arrow-fill,transparent)]"
      />
      <path
        data-arrow-stroke=""
        d={path}
        fill="none"
        strokeWidth="1"
        className="[stroke:var(--tooltip-arrow-stroke,transparent)]"
      />
    </svg>
  );
}
