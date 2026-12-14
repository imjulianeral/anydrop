"use client";

import { ChevronRight } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { SPRING_LAYOUT, SPRING_PRESS } from "#/lib/ease.ts";
import { cn } from "#/lib/utils.ts";

import { useAnimatedSidebar, useAnimatedSidebarPanel } from "./context";
import {
  LABEL_ENTER_TRANSITION,
  LABEL_EXIT_TRANSITION,
  REDUCED_TRANSITION,
} from "./motion";

export interface AnimatedSidebarMenuButtonProps {
  children: ReactNode;
  /** Icon shown before the label; stays visible in the collapsed rail. */
  icon?: ReactNode;
  /** Trailing content such as a count, hidden while collapsed. */
  badge?: ReactNode;
  /** Renders a link to this URL instead of a button. */
  href?: string;
  /** Marks the current page and moves the shared highlight here. Default: false */
  isActive?: boolean;
  /** Expanded state of a submenu this button toggles; also shows a chevron. */
  ariaExpanded?: boolean;
  /** Disables the item. Default: false */
  disabled?: boolean;
  /** Close the mobile drawer on select. Defaults to true unless `ariaExpanded` is set. */
  closeOnSelect?: boolean;
  /** Link target, used with `href`. */
  target?: "_blank" | "_self" | "_parent" | "_top";
  /** Link rel, used with `href`. Defaults to "noreferrer noopener" for `_blank`. */
  rel?: string;
  /** Called when the item is clicked. */
  onSelect?: () => void;
  /** Classes merged onto the button or link element. */
  className?: string;
}

export function AnimatedSidebarMenuButton({
  children,
  icon,
  badge,
  href,
  isActive = false,
  ariaExpanded,
  disabled = false,
  closeOnSelect,
  target,
  rel,
  onSelect,
  className,
}: AnimatedSidebarMenuButtonProps) {
  const context = useAnimatedSidebar();
  const panel = useAnimatedSidebarPanel();
  const textLabel = typeof children === "string" ? children : undefined;
  const collapsedLabel = panel.collapsed ? textLabel : undefined;

  const select = (
    event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>
  ) => {
    if (disabled) {
      event.preventDefault();
      return;
    }
    onSelect?.();
    const shouldCloseOnSelect = closeOnSelect ?? ariaExpanded === undefined;
    if (context.isMobile && shouldCloseOnSelect) {
      context.setOpenMobile(false);
    }
    // A submenu cannot render in the icon rail, so opening one from there
    // leaves its children unreachable - a pointer can still fall back to the
    // rail or the shortcut, a finger has nothing. Selecting a group unfolds
    // the panel that is about to hold it.
    if (ariaExpanded !== undefined && panel.collapsed && !context.isMobile) {
      context.setOpen(true);
    }
  };

  const content = (
    <MenuButtonContent
      isActive={isActive}
      icon={icon}
      badge={badge}
      ariaExpanded={ariaExpanded}
      collapsed={panel.collapsed}
    >
      {children}
    </MenuButtonContent>
  );

  const interactiveClassName = cn(
    "relative flex min-h-9 w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-full px-3 text-left text-sm font-medium outline-none",
    "text-muted-foreground hover:text-foreground transition-colors",
    "focus-visible:bg-muted/70 focus-visible:ring-ring focus-visible:ring-2",
    isActive && "text-foreground",
    disabled && "cursor-not-allowed opacity-40",
    className
  );

  return href ? (
    <motion.a
      href={href}
      target={target}
      rel={rel ?? (target === "_blank" ? "noreferrer noopener" : undefined)}
      aria-current={isActive ? "page" : undefined}
      aria-expanded={ariaExpanded}
      aria-disabled={disabled || undefined}
      aria-label={collapsedLabel}
      title={collapsedLabel}
      tabIndex={disabled ? -1 : undefined}
      onClick={select}
      whileTap={context.reduce || disabled ? undefined : { scale: 0.98 }}
      transition={SPRING_PRESS}
      className={interactiveClassName}
    >
      {content}
    </motion.a>
  ) : (
    <motion.button
      type="button"
      disabled={disabled}
      aria-current={isActive ? "page" : undefined}
      aria-expanded={ariaExpanded}
      aria-label={collapsedLabel}
      title={collapsedLabel}
      onClick={select}
      whileTap={context.reduce || disabled ? undefined : { scale: 0.98 }}
      transition={SPRING_PRESS}
      className={interactiveClassName}
    >
      {content}
    </motion.button>
  );
}

function labelTransition(reduce: boolean, collapsed: boolean) {
  if (reduce) {
    return REDUCED_TRANSITION;
  }
  return collapsed ? LABEL_EXIT_TRANSITION : LABEL_ENTER_TRANSITION;
}

function MenuButtonContent({
  isActive,
  icon,
  badge,
  ariaExpanded,
  collapsed,
  children,
}: {
  isActive: boolean;
  icon: ReactNode;
  badge: ReactNode;
  ariaExpanded: boolean | undefined;
  collapsed: boolean;
  children: ReactNode;
}) {
  const context = useAnimatedSidebar();
  return (
    <>
      {isActive ? (
        <motion.span
          layoutId={context.layoutId}
          transition={context.reduce ? { duration: 0 } : SPRING_LAYOUT}
          className="bg-muted absolute inset-0 rounded-full"
        />
      ) : null}
      {icon ? (
        <span
          aria-hidden="true"
          className="relative z-10 grid size-5 shrink-0 place-items-center"
        >
          {icon}
        </span>
      ) : null}
      <motion.span
        initial={false}
        animate={{
          opacity: collapsed ? 0 : 1,
          x: collapsed ? -4 : 0,
        }}
        transition={labelTransition(context.reduce, collapsed)}
        aria-hidden={collapsed}
        className={cn(
          "relative z-10 min-w-0 flex-1 truncate",
          collapsed && "pointer-events-none"
        )}
      >
        {children}
      </motion.span>
      {badge && !collapsed ? (
        <span className="text-muted-foreground relative z-10 shrink-0 text-xs">
          {badge}
        </span>
      ) : null}
      {ariaExpanded === undefined ? null : (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            opacity: collapsed ? 0 : 1,
            rotate: ariaExpanded ? 90 : 0,
            x: collapsed ? 4 : 0,
          }}
          transition={context.reduce ? { duration: 0 } : SPRING_LAYOUT}
          className="text-muted-foreground relative z-10 grid size-4 shrink-0 place-items-center"
        >
          <ChevronRight className="size-3.5" />
        </motion.span>
      )}
    </>
  );
}
