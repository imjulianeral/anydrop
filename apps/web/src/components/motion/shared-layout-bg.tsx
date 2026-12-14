"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { HTMLMotionProps, Variants } from "motion/react";
import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  useRef,
  useState,
} from "react";
import type {
  HTMLAttributes,
  FocusEvent,
  MouseEvent,
  ReactElement,
  ReactNode,
  Ref,
} from "react";

import { SPRING_LAYOUT } from "#/lib/ease.ts";
import { cn } from "#/lib/utils.ts";

export interface SharedLayoutBgProps extends Omit<
  HTMLAttributes<HTMLElement>,
  "children"
> {
  children: ReactNode;
  /** Semantic container used for the children. */
  as?: "div" | "ul";
  /** Tailwind class applied to the moving pill. Defaults to a subtle foreground tint. */
  pillClassName?: string;
  /** Horizontal inset of the pill relative to each row (px). Default 20. */
  inset?: number;
  /** Optional positioning override for the pill wrapper inside each item. */
  pillContainerClassName?: string;
}

const variants: Variants = {
  initial: { opacity: 0, filter: "blur(6px)" },
  animate: { opacity: 1, filter: "blur(0px)" },
  exit: (isActive: boolean) =>
    isActive ? {} : { opacity: 0, filter: "blur(6px)" },
};

const reducedVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: (isActive: boolean) => (isActive ? {} : { opacity: 0 }),
};

export function SharedLayoutBg({
  children,
  as = "div",
  className,
  onMouseLeave,
  onBlur,
  pillClassName,
  pillContainerClassName,
  inset = 20,
  ref: forwardedRef,
  ...props
}: SharedLayoutBgProps & { ref?: Ref<HTMLElement> }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const uid = useId();
  const reduce = useReducedMotion();
  // Focus leaving the list only clears the pill when the pointer is not
  // still resting on an item.
  const hovering = useRef(false);

  // oxlint-disable-next-line react/no-react-children -- Each child item gets the shared hover pill.
  const renderedChildren = Children.toArray(children)
    .filter(isValidElement)
    // oxlint-disable-next-line react/refs -- The hover ref is read in the item's event handlers, not during render.
    .map((child, index) => {
      const el = child as ReactElement<{
        className?: string;
        onMouseEnter?: (event: MouseEvent<HTMLElement>) => void;
        onFocus?: (event: FocusEvent<HTMLElement>) => void;
        children?: ReactNode;
      }>;
      const childKey = el.key ? String(el.key) : `item-${index}`;
      // oxlint-disable-next-line react/no-clone-element -- Adds the pill and hover tracking to the caller's item.
      return cloneElement(
        el,
        {
          key: childKey,
          className: cn("relative", el.props.className),
          onMouseEnter: (event: MouseEvent<HTMLElement>) => {
            el.props.onMouseEnter?.(event);
            hovering.current = true;
            setActiveId(childKey);
          },
          // Focus bubbles in React, so a link or button anywhere inside the
          // item brings the pill to it for keyboard users too.
          onFocus: (event: FocusEvent<HTMLElement>) => {
            el.props.onFocus?.(event);
            setActiveId(childKey);
          },
        },
        <>
          <AnimatePresence custom={activeId !== null}>
            {activeId === null ? null : (
              <motion.div
                variants={reduce ? reducedVariants : variants}
                initial="initial"
                animate="animate"
                exit="exit"
                custom={activeId !== null}
                className={cn(
                  "pointer-events-none absolute inset-y-0 -right-(--pill-inset) -left-(--pill-inset)",
                  pillContainerClassName
                )}
                style={{ "--pill-inset": `${inset}px` }}
              >
                {activeId === childKey ? (
                  <motion.div
                    layoutId={`shared-bg-${uid}`}
                    transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                    className={cn(
                      "bg-muted/80 pointer-events-none h-full w-full rounded-2xl",
                      pillClassName
                    )}
                  />
                ) : null}
              </motion.div>
            )}
          </AnimatePresence>
          <div className="relative z-10">{el.props.children}</div>
        </>
      );
    });

  const handleMouseLeave = (event: MouseEvent<HTMLElement>) => {
    hovering.current = false;
    // Keep the pill on a focused item so keyboard position stays visible.
    if (!event.currentTarget.contains(document.activeElement)) {
      setActiveId(null);
    }
    onMouseLeave?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (
      !hovering.current &&
      !(next instanceof Node && event.currentTarget.contains(next))
    ) {
      setActiveId(null);
    }
    onBlur?.(event);
  };

  // layoutRoot scopes the pill's layout projection to this list, so fixed or
  // scrolled ancestors can't smear scroll offsets into its movement.
  return as === "ul" ? (
    <motion.ul
      {...(props as HTMLMotionProps<"ul">)}
      ref={forwardedRef as Ref<HTMLUListElement>}
      layoutRoot
      onMouseLeave={handleMouseLeave}
      onBlur={handleBlur}
      className={cn("flex w-full flex-col", className)}
    >
      {renderedChildren}
    </motion.ul>
  ) : (
    <motion.div
      {...(props as HTMLMotionProps<"div">)}
      ref={forwardedRef as Ref<HTMLDivElement>}
      layoutRoot
      onMouseLeave={handleMouseLeave}
      onBlur={handleBlur}
      className={cn("flex w-full flex-col", className)}
    >
      {renderedChildren}
    </motion.div>
  );
}
