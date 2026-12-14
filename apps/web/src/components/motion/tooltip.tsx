"use client";
// beui.dev/components/motion/tooltip

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ComponentProps,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  Ref,
  RefObject,
} from "react";
import { createPortal } from "react-dom";

import { TooltipSurface } from "#/components/motion/tooltip-surface.tsx";
import { EASE_OUT, SPRING_LAYOUT } from "#/lib/ease.ts";
import { useDismiss } from "#/lib/hooks/use-dismiss.ts";
import type { DismissReason } from "#/lib/hooks/use-dismiss.ts";
import { useHoverGesture } from "#/lib/hooks/use-hover-gesture.ts";
import { useTapGesture } from "#/lib/hooks/use-tap-gesture.ts";
import { assignRef } from "#/lib/merge-refs.ts";
import { cn } from "#/lib/utils.ts";

import {
  focusFromKeyboard,
  graceArea,
  inBox,
  inPolygon,
  watchModality,
} from "./tooltip/grace";
import { TooltipArrow, TooltipPositioner } from "./tooltip/positioner";
import { useTooltipPointer } from "./tooltip/use-position";
import type {
  TooltipAlign,
  TooltipAnchor,
  TooltipPoint,
  TooltipSide,
} from "./tooltip/use-position";

export type { TooltipAlign, TooltipSide } from "./tooltip/use-position";

/* -------------------------------------------------------------------------- */
/* Provider                                                                   */
/* -------------------------------------------------------------------------- */

interface TooltipTiming {
  /** Delay before a hover opens a tooltip (ms). */
  delay: number;
  /** Delay before a tooltip closes once the pointer has left it (ms). */
  closeDelay: number;
  /** After one tooltip closes, others open instantly for this long (ms). */
  skipDelay: number;
}

const TimingContext = createContext<TooltipTiming>({
  delay: 120,
  closeDelay: 0,
  skipDelay: 300,
});

export interface TooltipProviderProps extends Partial<TooltipTiming> {
  children: ReactNode;
}

/** Shared timing for every tooltip inside it. Optional: tooltips work without one. */
export function TooltipProvider({ children, ...timing }: TooltipProviderProps) {
  const parent = useContext(TimingContext);
  const delay = timing.delay ?? parent.delay;
  const closeDelay = timing.closeDelay ?? parent.closeDelay;
  const skipDelay = timing.skipDelay ?? parent.skipDelay;
  const value = useMemo(
    () => ({ delay, closeDelay, skipDelay }),
    [delay, closeDelay, skipDelay]
  );
  return (
    <TimingContext.Provider value={value}>{children}</TimingContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Root                                                                       */
/* -------------------------------------------------------------------------- */

// Moving along a toolbar should feel instant after the first label, and only
// one label may show at a time: a keyboard-focused control and a hovered one
// would otherwise both claim the screen.
let lastClosedAt = 0;
let current: { close: () => void } | null = null;

function isEmpty(content: ReactNode) {
  return (
    content === null ||
    content === undefined ||
    content === false ||
    content === ""
  );
}

interface TooltipContextValue {
  open: boolean;
  /** Show and hide without animating (keyboard focus, a warm toolbar, a replaced label). */
  instant: boolean;
  contentId: string;
  labelId: string;
  asLabel: boolean;
  empty: boolean;
  followCursor: boolean;
  anchor: TooltipAnchor | null;
  /** True when a TooltipTrigger owns the anchor; false for an external `anchorRef`. */
  triggered: boolean;
  floatingRef: RefObject<HTMLSpanElement | null>;
  pointer: ReturnType<typeof useTooltipPointer>;
  setTrigger: (element: TooltipAnchor | null) => void;
  setEmpty: (empty: boolean) => void;
  close: () => void;
  onContentEnter: () => void;
  onContentLeave: (event: ReactPointerEvent) => void;
}

const TooltipContext = createContext<TooltipContextValue | null>(null);

function useTooltipContext(part: string) {
  const context = useContext(TooltipContext);
  if (!context) {
    throw new Error(`${part} must be used inside <Tooltip>`);
  }
  return context;
}

export interface TooltipRootProps {
  children?: ReactNode;
  /** Whether to show the tooltip in controlled use. An inert anchor keeps it hidden. */
  open?: boolean;
  /** Whether the tooltip starts shown when uncontrolled. Default: false */
  defaultOpen?: boolean;
  /** Called when the tooltip requests to show or hide, including when its anchor becomes inert. */
  onOpenChange?: (open: boolean) => void;
  /** Delay before showing on hover (ms). Keyboard focus shows immediately. */
  delay?: number;
  /** Delay before hiding once the pointer has left (ms). */
  closeDelay?: number;
  /** Never show, e.g. while the label it carries is already visible. */
  disabled?: boolean;
  /**
   * Use the tooltip as the trigger's accessible name rather than its
   * description. For icon-only controls whose only label is the tooltip.
   */
  asLabel?: boolean;
  /** Follow real pointer coordinates; keyboard focus still uses the anchor. */
  followCursor?: boolean;
  /** Existing anchor for controlled integrations such as chart cells. */
  anchorRef?: RefObject<TooltipAnchor | null>;
  /** Id of the tooltip surface, for anchors that reference it themselves. */
  id?: string;
}

function TooltipRoot({
  children,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  delay: delayProp,
  closeDelay: closeDelayProp,
  disabled = false,
  asLabel = false,
  followCursor = false,
  anchorRef,
  id,
  initialEmpty = false,
}: TooltipRootProps & { initialEmpty?: boolean }) {
  const timing = useContext(TimingContext);
  const delay = delayProp ?? timing.delay;
  const closeDelay = closeDelayProp ?? timing.closeDelay;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const requestedOpen = controlledOpen ?? uncontrolledOpen;
  const [anchorInert, setAnchorInert] = useState(false);
  const open = requestedOpen && !anchorInert;
  // Keyboard focus and a warm toolbar show the label at once; animating
  // something seen this often only makes it feel slow.
  const [instant, setInstant] = useState(false);
  const [empty, setEmpty] = useState(initialEmpty);
  const [trigger, setTrigger] = useState<TooltipAnchor | null>(null);
  const [external, setExternal] = useState<TooltipAnchor | null>(null);
  const anchor = anchorRef ? external : trigger;
  const generatedId = useId();
  const contentId = id ?? `${generatedId}-content`;
  const labelId = `${generatedId}-label`;
  const floatingRef = useRef<HTMLSpanElement | null>(null);
  const anchorObject = useRef<TooltipAnchor | null>(null);
  const pointer = useTooltipPointer(anchor, followCursor);

  // An external ref can attach after this component renders; read it once it has.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- Runs after every render on purpose: a ref changing is not a render input.
  useLayoutEffect(() => {
    if (!anchorRef) {
      return;
    }
    const element = anchorRef.current ?? null;
    if (element !== external) {
      setExternal(element);
    }
  });

  // Everything the event listeners read, current without re-binding them.
  const latest = useRef({
    open: requestedOpen,
    delay,
    closeDelay,
    disabled,
    empty,
    onOpenChange,
    controlled: false,
  });
  useLayoutEffect(() => {
    anchorObject.current = anchor;
    latest.current = {
      open: requestedOpen,
      delay,
      closeDelay,
      disabled,
      empty,
      onOpenChange,
      controlled: controlledOpen !== undefined,
    };
  });

  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const grace = useRef<(() => void) | null>(null);
  const self = useRef<{ close: () => void }>({ close: () => null });

  const clearTimers = useCallback(() => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
    }
    openTimer.current = null;
    closeTimer.current = null;
  }, []);

  const stopGrace = useCallback(() => {
    grace.current?.();
    grace.current = null;
  }, []);

  // Only a real change reaches the consumer: a pointer leaving a closed
  // tooltip is not news.
  const commit = useCallback((next: boolean) => {
    if (latest.current.open === next) {
      return;
    }
    if (!latest.current.controlled) {
      setUncontrolledOpen(next);
    }
    latest.current.onOpenChange?.(next);
  }, []);

  const openNow = useCallback(
    (now = false) => {
      clearTimers();
      stopGrace();
      if (
        latest.current.disabled ||
        latest.current.empty ||
        anchorObject.current?.closest("[inert]")
      ) {
        return;
      }
      // The label being replaced leaves at once, so two never show together.
      if (current && current !== self.current) {
        current.close();
      }
      ({ current } = self);
      setInstant(now);
      commit(true);
    },
    [clearTimers, stopGrace, commit]
  );

  const finish = useCallback(
    (now: boolean) => {
      clearTimers();
      stopGrace();
      if (latest.current.open) {
        lastClosedAt = Date.now();
      }
      if (current === self.current) {
        current = null;
      }
      if (latest.current.open) {
        setInstant(now);
      }
      commit(false);
    },
    [clearTimers, stopGrace, commit]
  );
  // Also a listener (window blur, outside press), so it takes no arguments.
  const close = useCallback(() => finish(false), [finish]);
  useLayoutEffect(() => {
    self.current.close = () => finish(true);
  }, [finish]);

  useLayoutEffect(() => {
    if (!requestedOpen || !anchor) {
      return;
    }
    // Inerting the anchor need not move the pointer. Close even if a pointer
    // corridor or close delay would otherwise keep the portaled label visible.
    let wasInert: boolean | undefined;
    const check = () => {
      const isInert = Boolean(anchor.closest("[inert]"));
      if (isInert === wasInert) {
        return;
      }
      wasInert = isInert;
      setAnchorInert(isInert);
      if (isInert) {
        finish(true);
      }
    };
    const observer = new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList")) {
        observeAncestors();
      }
      check();
    });
    const observeAncestors = () => {
      observer.disconnect();
      observer.observe(anchor, {
        attributes: true,
        attributeFilter: ["inert"],
      });
      for (
        let parent = anchor.parentElement;
        parent;
        parent = parent.parentElement
      ) {
        observer.observe(parent, {
          attributes: true,
          attributeFilter: ["inert"],
          childList: true,
        });
      }
      // A detached external anchor can reattach outside its old ancestry.
      if (!anchor.isConnected) {
        observer.observe(anchor.ownerDocument, {
          childList: true,
          subtree: true,
        });
      }
    };
    observeAncestors();
    check();
    return () => observer.disconnect();
  }, [anchor, requestedOpen, finish]);

  const requestOpen = useCallback(() => {
    clearTimers();
    if (
      latest.current.open ||
      latest.current.disabled ||
      latest.current.empty ||
      anchorObject.current?.closest("[inert]")
    ) {
      return;
    }
    // Warm: another label is still showing (the pointer is crossing to this
    // one), or one closed a moment ago. Either way, skip the delay and the fade.
    const warm =
      (current !== null && current !== self.current) ||
      Date.now() - lastClosedAt < timing.skipDelay;
    if (warm) {
      openNow(true);
    } else if (latest.current.delay <= 0) {
      openNow();
    } else {
      openTimer.current = setTimeout(() => openNow(), latest.current.delay);
    }
  }, [clearTimers, openNow, timing.skipDelay]);

  const requestClose = useCallback(() => {
    clearTimers();
    if (latest.current.closeDelay > 0) {
      closeTimer.current = setTimeout(close, latest.current.closeDelay);
    } else {
      close();
    }
  }, [clearTimers, close]);

  // Hold the label open while the pointer crosses from one box toward the other.
  const startGrace = useCallback(
    (exit: TooltipPoint, from: Element, to: Element | null) => {
      stopGrace();
      if (!to) {
        return requestClose();
      }
      const target = to.getBoundingClientRect();
      const origin = from.getBoundingClientRect();
      const corridor = graceArea(exit, target);
      const onMove = (event: PointerEvent) => {
        const point = { x: event.clientX, y: event.clientY };
        if (inBox(point, target) || inBox(point, origin)) {
          return;
        }
        if (!inPolygon(point, corridor)) {
          requestClose();
        }
      };
      document.addEventListener("pointermove", onMove);
      grace.current = () => document.removeEventListener("pointermove", onMove);
    },
    [stopGrace, requestClose]
  );

  const hover = useHoverGesture();
  const tap = useTapGesture<boolean>();

  // Listeners go on the trigger itself rather than on cloned props, so a
  // component that owns its own handlers keeps them, and no wrapper element
  // sits between the control and its layout.
  useEffect(() => {
    if (anchorRef || !trigger) {
      return;
    }
    watchModality();
    // A mouse press dismisses the label and keeps it away until the pointer
    // leaves; hovering a control you just clicked should not bring it back.
    let suppressed = false;
    // Focus that came from the keyboard holds the label open on its own.
    let keyboardFocus = false;

    const onEnter = (event: PointerEvent) => {
      if (!hover.enter(event)) {
        return;
      }
      stopGrace();
      if (closeTimer.current) {
        clearTimeout(closeTimer.current);
      }
      if (!suppressed) {
        requestOpen();
      }
    };
    const onLeave = (event: PointerEvent) => {
      if (!hover.leave(event)) {
        return;
      }
      suppressed = false;
      if (keyboardFocus) {
        return;
      }
      if (openTimer.current) {
        clearTimers();
        return;
      }
      if (latest.current.open && !followCursor) {
        startGrace(
          { x: event.clientX, y: event.clientY },
          trigger,
          floatingRef.current
        );
      } else {
        requestClose();
      }
    };
    const onDown = (event: PointerEvent) => {
      tap.start(event, latest.current.open);
      if (event.pointerType === "mouse") {
        suppressed = true;
        close();
      }
    };
    // A finger never hovers, and Safari does not focus a button on tap either,
    // so the label is only reachable if the tap itself toggles it. The click
    // carries no pointerType; the pointerdown before it says whether it was a
    // tap, and keyboard activation has none at all.
    const onClick = () => {
      const gesture = tap.take();
      if (!gesture || gesture.pointerType === "mouse") {
        return;
      }
      if (gesture.state) {
        close();
      } else {
        openNow();
      }
    };
    const onKey = () => tap.drop();
    const onFocusIn = () => {
      if (!focusFromKeyboard()) {
        return;
      }
      keyboardFocus = true;
      openNow(true);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (trigger.contains(event.relatedTarget as Node | null)) {
        return;
      }
      const fromKeyboard = keyboardFocus;
      keyboardFocus = false;
      // The inert observer owns this close, even when focus moves first.
      if (trigger.closest("[inert]")) {
        return;
      }
      finish(fromKeyboard);
    };

    // Both element kinds dispatch the same events; one type keeps the listeners typed.
    const el = trigger as HTMLElement;
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointercancel", tap.drop);
    el.addEventListener("click", onClick);
    el.addEventListener("keydown", onKey);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    return () => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointercancel", tap.drop);
      el.removeEventListener("click", onClick);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
    };
  }, [
    anchorRef,
    trigger,
    followCursor,
    hover,
    tap,
    requestOpen,
    requestClose,
    openNow,
    close,
    finish,
    clearTimers,
    stopGrace,
    startGrace,
  ]);

  // While open, a trigger that turns disabled loses focus without a blur event,
  // and a window that loses focus never reports the pointer leaving.
  useEffect(() => {
    if (!open || anchorRef || !trigger) {
      return;
    }
    const observer = new MutationObserver(() => {
      if (trigger.matches(":disabled, [aria-disabled='true']")) {
        close();
      }
    });
    observer.observe(trigger, {
      attributes: true,
      attributeFilter: ["disabled", "aria-disabled"],
    });
    window.addEventListener("blur", close);
    return () => {
      observer.disconnect();
      window.removeEventListener("blur", close);
    };
  }, [open, anchorRef, trigger, close]);

  // A chart drives its own open state and swaps content as it goes; only a
  // trigger-owned label closes itself for having nothing to say.
  useEffect(() => {
    if (disabled || (empty && !anchorRef)) {
      close();
    }
  }, [disabled, empty, anchorRef, close]);

  useEffect(
    () => () => {
      clearTimers();
      stopGrace();
      if (current === self.current) {
        current = null;
      }
    },
    [clearTimers, stopGrace]
  );

  const insideTooltip = useCallback(
    (target: Element) => Boolean(floatingRef.current?.contains(target)),
    []
  );
  // ...and closed by the next tap that lands somewhere else, or Escape. The
  // label covers nothing interactive, so that tap passes through to what it hit.
  // Escape is a key press, so the label goes at once.
  const dismiss = useCallback(
    (reason: DismissReason) => finish(reason === "escape"),
    [finish]
  );
  // Let other overlays handle presses and Tab on the anchor. The tooltip
  // still leaves anchor presses to the trigger, which records open on touch.
  useDismiss(open, dismiss, anchorObject, {
    ignore: insideTooltip,
    layerRef: floatingRef,
  });

  const onContentEnter = useCallback(() => {
    stopGrace();
    clearTimers();
  }, [stopGrace, clearTimers]);

  const onContentLeave = useCallback(
    (event: ReactPointerEvent) => {
      const floating = floatingRef.current;
      if (!floating) {
        return;
      }
      if (anchorRef) {
        // Bridge the small gap back onto a chart; it reopens on its own terms.
        clearTimers();
        closeTimer.current = setTimeout(close, 100);
        return;
      }
      startGrace(
        { x: event.clientX, y: event.clientY },
        floating,
        anchorObject.current
      );
    },
    [anchorRef, clearTimers, close, startGrace]
  );

  const value = useMemo<TooltipContextValue>(
    () => ({
      open,
      instant,
      contentId,
      labelId,
      asLabel,
      empty,
      followCursor,
      anchor,
      triggered: !anchorRef,
      floatingRef,
      pointer,
      setTrigger,
      setEmpty,
      close,
      onContentEnter,
      onContentLeave,
    }),
    [
      open,
      instant,
      contentId,
      labelId,
      asLabel,
      empty,
      followCursor,
      anchor,
      anchorRef,
      pointer,
      close,
      onContentEnter,
      onContentLeave,
    ]
  );

  return (
    <TooltipContext.Provider value={value}>{children}</TooltipContext.Provider>
  );
}

/* -------------------------------------------------------------------------- */
/* Trigger                                                                    */
/* -------------------------------------------------------------------------- */

function mergeIds(...ids: unknown[]) {
  return (
    ids.filter((value) => typeof value === "string" && value).join(" ") ||
    undefined
  );
}

export interface TooltipTriggerProps extends ComponentProps<"button"> {
  /** Use the single child element as the trigger instead of rendering a button. */
  asChild?: boolean;
}

export function TooltipTrigger({
  asChild = false,
  children,
  ref,
  ...props
}: TooltipTriggerProps) {
  const { open, contentId, labelId, asLabel, empty, setTrigger } =
    useTooltipContext("TooltipTrigger");
  const child = asChild && isValidElement(children) ? children : null;
  const childProps = (child?.props ?? props) as Record<string, unknown>;
  const childRef = child
    ? (childProps.ref as Ref<TooltipAnchor> | undefined)
    : undefined;
  const attached = useRef<TooltipAnchor | null>(null);

  const setRef = useCallback(
    (element: TooltipAnchor | null) => {
      attached.current = element;
      setTrigger(element);
      assignRef(childRef ?? (ref as Ref<TooltipAnchor> | undefined), element);
    },
    [setTrigger, childRef, ref]
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" && child && !attached.current) {
      console.warn(
        "TooltipTrigger: the child did not attach a ref, so the tooltip has nothing to listen to. Render a DOM element or a component that passes `ref` through."
      );
    }
  }, [child]);

  const aria = asLabel
    ? {
        "aria-labelledby": empty
          ? (childProps["aria-labelledby"] as string | undefined)
          : labelId,
      }
    : {
        "aria-describedby": mergeIds(
          childProps["aria-describedby"],
          open && !empty ? contentId : undefined
        ),
      };

  if (asChild) {
    if (!child) {
      return children;
    }
    // oxlint-disable-next-line react/no-clone-element, react/refs -- `asChild` makes the caller's element the trigger; the ref callback is only attached here, not read.
    return cloneElement(child as ReactElement<Record<string, unknown>>, {
      ref: setRef,
      ...aria,
    });
  }

  return (
    <button
      type="button"
      data-state={open ? "open" : "closed"}
      {...props}
      ref={setRef as Ref<HTMLButtonElement>}
      {...aria}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Content                                                                    */
/* -------------------------------------------------------------------------- */

export interface TooltipContentProps {
  children?: ReactNode;
  /** Preferred side of the anchor. Flips when there is no room. Default: "top" */
  side?: TooltipSide;
  /** Alignment along the chosen side. Default: "center" */
  align?: TooltipAlign;
  /** Gap between anchor and tooltip (px). */
  sideOffset?: number;
  /** Draw an arrow pointing at the anchor. */
  arrow?: boolean;
  /** Point within the anchor, as fractions of its rendered width and height. */
  anchorPoint?: TooltipPoint;
  /** Classes merged onto the tooltip surface. */
  className?: string;
}

export function TooltipContent({
  children,
  side = "top",
  align = "center",
  sideOffset,
  arrow = false,
  anchorPoint,
  className,
}: TooltipContentProps) {
  const {
    open,
    instant,
    contentId,
    labelId,
    asLabel,
    followCursor,
    anchor,
    floatingRef,
    pointer,
    setEmpty,
    close,
    onContentEnter,
    onContentLeave,
  } = useTooltipContext("TooltipContent");
  const empty = isEmpty(children);
  const arrowRef = useRef<SVGSVGElement | null>(null);

  useLayoutEffect(() => {
    setEmpty(empty);
  }, [empty, setEmpty]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <>
      {/* The name has to exist while the label is closed, so it lives apart from the surface. */}
      {asLabel && !empty ? (
        <span id={labelId} hidden>
          {children}
        </span>
      ) : null}
      {/* `custom` reaches a surface that is already exiting, so a label closed
          from the keyboard or replaced by a neighbour leaves without animating. */}
      <AnimatePresence custom={instant}>
        {open && !empty ? (
          <TooltipPositioner
            key="tooltip"
            anchor={anchor}
            floatingRef={floatingRef}
            arrowRef={arrow ? arrowRef : undefined}
            anchorPoint={anchorPoint}
            followCursor={followCursor}
            side={side}
            align={align}
            sideOffset={sideOffset}
            onDismiss={close}
            pointer={pointer}
          >
            {(positioned, isPresent, placedSide) => (
              <TooltipSurface
                id={asLabel ? undefined : contentId}
                aria-hidden={asLabel || undefined}
                ready={positioned}
                instant={instant}
                onPointerEnter={onContentEnter}
                onPointerLeave={onContentLeave}
                className={cn(
                  "max-w-[min(20rem,calc(100vw-16px))] break-words whitespace-normal",
                  isPresent && !followCursor
                    ? "pointer-events-auto"
                    : "pointer-events-none",
                  arrow && "relative",
                  className
                )}
              >
                {children}
                {arrow ? (
                  <TooltipArrow ref={arrowRef} side={placedSide} />
                ) : null}
              </TooltipSurface>
            )}
          </TooltipPositioner>
        ) : null}
      </AnimatePresence>
    </>,
    document.body
  );
}

/* -------------------------------------------------------------------------- */
/* Tooltip (root, or one-line shorthand when given `content`)                 */
/* -------------------------------------------------------------------------- */

export interface TooltipProps
  extends
    TooltipRootProps,
    Omit<TooltipContentProps, "children" | "className"> {
  /**
   * Shorthand: the tooltip's content. With it, `children` is the trigger
   * element; without it, compose `TooltipTrigger` and `TooltipContent`.
   */
  content?: ReactNode;
  /** Shorthand only: classes for the tooltip surface. */
  className?: string;
  /** Inside a `TooltipGroup` only: classes for the span around the trigger. */
  wrapperClassName?: string;
}

export function Tooltip(props: TooltipProps) {
  const group = useContext(TooltipGroupContext);
  // A controlled or externally anchored tooltip is driven from outside the
  // group, so it keeps a surface of its own.
  if (
    group &&
    "content" in props &&
    !props.anchorRef &&
    props.open === undefined
  ) {
    return <GroupedTooltip group={group} {...props} />;
  }
  if (!("content" in props)) {
    return <TooltipRoot {...props} />;
  }
  const {
    content,
    children,
    side,
    align,
    sideOffset,
    arrow,
    anchorPoint,
    className,
    wrapperClassName: _wrapperClassName,
    ...root
  } = props;
  if (!root.anchorRef && !isValidElement(children)) {
    return children ?? null;
  }
  return (
    <TooltipRoot {...root} initialEmpty={isEmpty(content)}>
      {isValidElement(children) ? (
        <TooltipTrigger asChild>{children}</TooltipTrigger>
      ) : null}
      <TooltipContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        arrow={arrow}
        anchorPoint={anchorPoint}
        className={className}
      >
        {content}
      </TooltipContent>
    </TooltipRoot>
  );
}

/* -------------------------------------------------------------------------- */
/* Group: one shared surface that glides between triggers                     */
/* -------------------------------------------------------------------------- */

type Side = TooltipSide;
type Anchor = TooltipAnchor;

// Gap between trigger and tooltip, in px.
const GAP = 8;

// Centering transform for the fixed-positioned anchor point, per side.
const anchorTransform: Record<Side, string> = {
  top: "-translate-x-1/2 -translate-y-full",
  bottom: "-translate-x-1/2",
  left: "-translate-x-full -translate-y-1/2",
  right: "-translate-y-1/2",
};

const transformOrigin: Record<Side, string> = {
  top: "center bottom",
  bottom: "center top",
  left: "right center",
  right: "left center",
};

// Once any tooltip has just closed, neighbouring tooltips open without the
// initial delay — moving along a toolbar feels instant after the first one.
const WARM_WINDOW_MS = 300;
let lastHiddenAt = 0;

const INSTANT = { duration: 0 } as const;

// Anchor point in viewport coords, on the edge of the trigger facing `side`.
// Position:fixed means these viewport coords place the tooltip directly, so
// it escapes every ancestor's stacking context and overflow.
function anchorCoords(
  anchor: Anchor,
  side: Side,
  surface: HTMLElement | null,
  anchorPoint?: { x: number; y: number }
) {
  const r = anchor.getBoundingClientRect();
  const cx = r.left + r.width * (anchorPoint?.x ?? 0.5);
  const cy = r.top + r.height * (anchorPoint?.y ?? 0.5);
  const point: Record<Side, { top: number; left: number }> = {
    top: { top: (anchorPoint ? cy : r.top) - GAP, left: cx },
    bottom: { top: (anchorPoint ? cy : r.bottom) + GAP, left: cx },
    left: { top: cy, left: (anchorPoint ? cx : r.left) - GAP },
    right: { top: cy, left: (anchorPoint ? cx : r.right) + GAP },
  };
  const next = point[side];
  const width = surface?.offsetWidth ?? 0;
  const height = surface?.offsetHeight ?? 0;
  const offsets: Record<Side, { dx: number; dy: number }> = {
    top: { dx: width / 2, dy: height },
    bottom: { dx: width / 2, dy: 0 },
    left: { dx: width, dy: height / 2 },
    right: { dx: 0, dy: height / 2 },
  };
  const { dx, dy } = offsets[side];
  next.left = Math.max(
    GAP + dx,
    Math.min(next.left, window.innerWidth - GAP - width + dx)
  );
  next.top = Math.max(
    GAP + dy,
    Math.min(next.top, window.innerHeight - GAP - height + dy)
  );
  return next;
}

interface GroupTarget {
  anchor: Anchor;
  className?: string;
  id: string;
  side: Side;
}

interface TooltipGroupValue {
  activeId: string | null;
  /** Whose content the surface holds. Outlives `activeId` while it fades out. */
  labelId: string | null;
  /** Where that tooltip renders its content, inside the shared surface. */
  slot: HTMLElement | null;
  /** Open on `target`: after `delay` from closed, at once when moving over. */
  show: (target: GroupTarget, delay: number) => void;
  /** Withdraw a tooltip that is still waiting out its delay. */
  cancel: (id: string) => void;
  /** Close if `id` is the one showing, unless a sibling takes over first. */
  hide: (id: string) => void;
  /** Close whichever tooltip is showing. */
  close: () => void;
}

const TooltipGroupContext = createContext<TooltipGroupValue | null>(null);

/** The enclosing `TooltipGroup`, for the element that bounds it. */
export function useTooltipGroup() {
  return useContext(TooltipGroupContext);
}

/**
 * Tooltips inside a group share one surface. It opens on the first trigger and
 * then glides to whichever trigger the pointer or focus moves to, instead of
 * closing and reopening on the way across. Labels stay on one line.
 *
 * A pointer leaving a trigger does not close the tooltip, since the gap to the
 * next trigger is still the group. Whatever bounds the triggers says when the
 * pointer has left for good, by calling `useTooltipGroup().close`.
 */
export function TooltipGroup({ children }: { children: ReactNode }) {
  // The last trigger shown stays as `target` after closing, so the surface
  // keeps its label while it fades out.
  const [target, setTarget] = useState<GroupTarget | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    instant: boolean;
  } | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [slot, setSlot] = useState<HTMLSpanElement | null>(null);
  const active = useRef<GroupTarget | null>(null);
  // The one thing waiting to happen: a trigger's delayed open, or (`id: null`)
  // the close a blur leaves time for the next focus to call off.
  const pending = useRef<{
    id: string | null;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const placedFor = useRef<string | null>(null);
  const surfaceRef = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();

  const settle = useCallback(() => {
    if (pending.current) {
      clearTimeout(pending.current.timer);
      pending.current = null;
    }
  }, []);

  const activate = useCallback(
    (next: GroupTarget | null) => {
      settle();
      if (next === null) {
        if (active.current) {
          lastHiddenAt = Date.now();
        }
        // The next open starts fresh rather than gliding in from here.
        setCoords(null);
        setWidth(null);
        setOpen(false);
      } else {
        setTarget(next);
        setOpen(true);
      }
      active.current = next;
    },
    [settle]
  );

  const show = useCallback(
    (next: GroupTarget, delay: number) => {
      settle();
      if (active.current?.id === next.id) {
        return;
      }
      const warm =
        active.current !== null || Date.now() - lastHiddenAt < WARM_WINDOW_MS;
      if (warm || delay <= 0) {
        activate(next);
        return;
      }
      pending.current = {
        id: next.id,
        timer: setTimeout(() => activate(next), delay),
      };
    },
    [activate, settle]
  );

  const cancel = useCallback(
    (id: string) => {
      if (pending.current?.id === id) {
        settle();
      }
    },
    [settle]
  );

  const close = useCallback(() => activate(null), [activate]);

  const hide = useCallback(
    (id: string) => {
      if (active.current?.id !== id) {
        cancel(id);
        return;
      }
      settle();
      pending.current = { id: null, timer: setTimeout(close, 0) };
    },
    [cancel, close, settle]
  );

  // Takes the target the surface was rendered for, not `active`: that ref runs
  // ahead of the render, and a resize tick landing in between would otherwise
  // jump the surface to a trigger it has not started gliding to yet. A tick
  // landing after a close must not put back the coords the close just dropped.
  const place = useCallback((shown: GroupTarget, instant: boolean) => {
    if (!active.current) {
      return;
    }
    const next = anchorCoords(shown.anchor, shown.side, surfaceRef.current);
    setCoords((previous) =>
      previous?.top === next.top && previous.left === next.left
        ? previous
        : { ...next, instant }
    );
  }, []);

  const positioned = coords !== null;
  useLayoutEffect(() => {
    if (!(open && target)) {
      placedFor.current = null;
      return;
    }
    // Only a move from one open trigger to another glides. Opening, and
    // tracking a trigger that moved or resized, places the surface outright.
    const moved = placedFor.current !== null && placedFor.current !== target.id;
    placedFor.current = target.id;
    place(target, !moved);
    const track = () => place(target, true);
    const observer = new ResizeObserver(track);
    observer.observe(target.anchor);
    if (positioned && surfaceRef.current) {
      observer.observe(surfaceRef.current);
    }
    window.addEventListener("scroll", track, true);
    window.addEventListener("resize", track);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", track, true);
      window.removeEventListener("resize", track);
    };
  }, [open, target, positioned, place]);

  // The label's own width, so the surface can animate to it when the content
  // changes under it. The slot is empty for a moment as the surface opens, and
  // measuring it then would open every tooltip by growing out of a dot.
  useLayoutEffect(() => {
    if (!slot) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (active.current && slot.firstChild) {
        setWidth(entry?.borderBoxSize[0]?.inlineSize ?? slot.offsetWidth);
      }
    });
    observer.observe(slot);
    return () => observer.disconnect();
  }, [slot]);

  const insideAnchor = useCallback(
    (element: Element) => Boolean(active.current?.anchor.contains(element)),
    []
  );
  useDismiss(open, close, null, { ignore: insideAnchor });

  useEffect(() => settle, [settle]);

  const labelId = target?.id ?? null;
  const activeId = open ? labelId : null;
  const group = useMemo<TooltipGroupValue>(
    () => ({ activeId, cancel, close, hide, labelId, show, slot }),
    [activeId, cancel, close, hide, labelId, show, slot]
  );

  return (
    <TooltipGroupContext.Provider value={group}>
      {children}
      {typeof document === "undefined"
        ? null
        : createPortal(
            <AnimatePresence>
              {open && target && coords ? (
                <motion.span
                  className={cn(
                    "pointer-events-none fixed top-0 left-0 z-[9999]",
                    anchorTransform[target.side]
                  )}
                  initial={{ x: coords.left, y: coords.top }}
                  animate={{ x: coords.left, y: coords.top }}
                  transition={
                    coords.instant || reduce ? INSTANT : SPRING_LAYOUT
                  }
                >
                  <TooltipSurface
                    ref={surfaceRef}
                    id={target.id}
                    style={{ "--tooltip-origin": transformOrigin[target.side] }}
                    className={cn("px-0", target.className)}
                  >
                    <motion.span
                      className="block max-w-[calc(100vw-18px)] overflow-hidden"
                      initial={false}
                      animate={width === null ? undefined : { width }}
                      transition={reduce ? INSTANT : SPRING_LAYOUT}
                    >
                      <span ref={setSlot} className="inline-block px-2.5" />
                    </motion.span>
                  </TooltipSurface>
                </motion.span>
              ) : null}
            </AnimatePresence>,
            document.body
          )}
    </TooltipGroupContext.Provider>
  );
}

interface GroupTriggerProps {
  id: string;
  open: boolean;
  ref: RefObject<HTMLSpanElement | null>;
  className?: string;
  children: ReactElement;
  /** A resting pointer arrived, or focus did. */
  onShow: () => void;
  /** The pointer that was resting here left. */
  onLeave: () => void;
  onBlur: () => void;
  /** A finger or pen tapped. `wasOpen` is what the tap started against. */
  onTap: (wasOpen: boolean) => void;
}

/** The span around a trigger that turns its pointer and focus events into tooltip intent. */
function GroupTrigger({
  id,
  open,
  ref,
  className,
  children,
  onShow,
  onLeave,
  onBlur,
  onTap,
}: GroupTriggerProps) {
  const hover = useHoverGesture();
  // A finger never hovers, and Safari does not focus a button on tap either, so
  // the label is only reachable if the tap itself opens the tooltip. A click
  // carries no pointerType, so the pointerdown that preceded it is what says
  // whether this was a tap; keyboard activation arrives with no pointerdown at
  // all, and focus has already shown the label there.
  const tap = useTapGesture<boolean>();

  // The label describes the trigger, so it has to name the trigger itself.
  // Everything else the tooltip needs is read off the anchor below instead of
  // cloned on: a handler written onto the child is the child's handler as far
  // as that child can tell, and a component that owns its activation —
  // hard-wiring onClick and spreading the rest of its props over it, as
  // ThemeToggle does — then runs the tooltip's instead of its own. Composing
  // with `props.onClick` cannot save it either, because a component element's
  // props hold nothing the component does internally.
  // oxlint-disable-next-line react/no-clone-element -- Only adds aria-describedby; see above.
  const trigger = cloneElement(
    children as ReactElement<Record<string, unknown>>,
    {
      "aria-describedby": id,
    }
  );

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- This wrapper observes bubbling trigger events without replacing the control's handlers.
    <span
      ref={ref}
      className={cn("relative inline-flex align-middle", className)}
      // Pointer events, not the mouse pair: a tap fires compatibility
      // mouseenter/mouseleave that carry no pointerType, which raced the tap
      // path into opening and closing the same label.
      onPointerEnter={(event: ReactPointerEvent) => {
        if (hover.enter(event)) {
          onShow();
        }
      }}
      onPointerLeave={(event: ReactPointerEvent) => {
        if (hover.leave(event)) {
          onLeave();
        }
      }}
      onFocus={() => onShow()}
      onBlur={() => onBlur()}
      onPointerDown={(event: ReactPointerEvent) => tap.start(event, open)}
      // A gesture the platform took away sends no click, and a key press
      // starts an activation that never had a pointer behind it. Either way
      // the record has to go, or the next click reads a finger that has long
      // since lifted.
      onPointerCancel={() => tap.drop()}
      onKeyDown={() => tap.drop()}
      onClick={() => {
        const gesture = tap.take();
        if (gesture && gesture.pointerType !== "mouse") {
          onTap(gesture.state);
        }
      }}
    >
      {trigger}
    </span>
  );
}

/** A trigger whose label shows on its group's shared surface. */
function GroupedTooltip({
  group,
  content,
  children,
  side = "top",
  delay = 120,
  className,
  wrapperClassName,
  id: providedId,
}: TooltipProps & { group: TooltipGroupValue }) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const { activeId, cancel, close, hide, labelId, show, slot } = group;
  const open = activeId === id;

  const showAfter = (wait: number) => {
    if (wrapperRef.current) {
      show({ anchor: wrapperRef.current, className, id, side }, wait);
    }
  };

  // A trigger that goes away takes its label with it.
  useEffect(() => () => hide(id), [hide, id]);

  if (!isValidElement(children)) {
    return children;
  }

  return (
    <>
      <GroupTrigger
        id={id}
        open={open}
        ref={wrapperRef}
        className={wrapperClassName}
        onShow={() => showAfter(delay)}
        onLeave={() => cancel(id)}
        onBlur={() => hide(id)}
        onTap={(wasOpen) => (wasOpen ? close() : showAfter(0))}
      >
        {children}
      </GroupTrigger>
      {labelId === id && slot
        ? createPortal(
            <motion.span
              className="block"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
            >
              {content}
            </motion.span>,
            slot
          )
        : null}
    </>
  );
}
