"use client";
// beui.dev/components/motion/animated-sidebar

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { HTMLMotionProps } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  Ref,
  ButtonHTMLAttributes,
  CSSProperties,
  HTMLAttributes,
  ReactNode,
} from "react";

import { SharedLayoutBg } from "#/components/motion/shared-layout-bg.tsx";
import { SPRING_LAYOUT } from "#/lib/ease.ts";
import { useMessages } from "#/lib/i18n.tsx";
import { cn } from "#/lib/utils.ts";

import {
  AnimatedSidebarContext,
  AnimatedSidebarPanelContext,
  animatedSidebarMessages,
  useAnimatedSidebar,
  useAnimatedSidebarPanel,
} from "./animated-sidebar/context";
import type {
  AnimatedSidebarMessages,
  SidebarCollapsible,
  SidebarSide,
  SidebarVariant,
} from "./animated-sidebar/context";
import { MobileSidebar } from "./animated-sidebar/mobile-sidebar";
import {
  PANEL_TRANSITION,
  REDUCED_TRANSITION,
  SIDEBAR_MORPH_TRANSITION,
  SUBMENU_ITEM_VARIANTS,
  SUBMENU_VARIANTS,
} from "./animated-sidebar/motion";
import { useIsMobile } from "./animated-sidebar/use-is-mobile";

export {
  AnimatedSidebarMenuSubButton,
  type AnimatedSidebarMenuSubButtonProps,
} from "./animated-sidebar/menu-sub-button";
export {
  AnimatedSidebarMenuButton,
  type AnimatedSidebarMenuButtonProps,
} from "./animated-sidebar/menu-button";
export {
  type AnimatedSidebarMessages,
  animatedSidebarMessages,
  useAnimatedSidebar,
} from "./animated-sidebar/context";

const SIDEBAR_KEYBOARD_SHORTCUT = "b";

type SidebarProviderStyle = CSSProperties & {
  "--sidebar-width"?: string;
  "--sidebar-width-icon"?: string;
  "--sidebar-width-mobile"?: string;
};

export interface AnimatedSidebarProviderProps extends HTMLAttributes<HTMLDivElement> {
  /** Whether the desktop sidebar is expanded, for controlled use. */
  open?: boolean;
  /** Whether the desktop sidebar starts expanded when uncontrolled. Default: true */
  defaultOpen?: boolean;
  /** Called with the next state when the desktop sidebar expands or collapses. */
  onOpenChange?: (open: boolean) => void;
  /** Whether the mobile drawer is open, for controlled use. */
  openMobile?: boolean;
  /** Whether the mobile drawer starts open when uncontrolled. Default: false */
  defaultOpenMobile?: boolean;
  /** Called with the next state when the mobile drawer opens or closes. */
  onOpenMobileChange?: (open: boolean) => void;
  /** Inline styles; set `--sidebar-width`, `--sidebar-width-icon` or `--sidebar-width-mobile` here. */
  style?: SidebarProviderStyle;
  /** Override any built-in string. */
  labels?: Partial<AnimatedSidebarMessages>;
}

export function AnimatedSidebarProvider({
  children,
  open,
  defaultOpen = true,
  onOpenChange,
  openMobile,
  defaultOpenMobile = false,
  onOpenMobileChange,
  className,
  style,
  labels,
  ...props
}: AnimatedSidebarProviderProps) {
  const t = useMessages("animatedSidebar", animatedSidebarMessages, labels);
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [internalOpenMobile, setInternalOpenMobile] =
    useState(defaultOpenMobile);
  const isMobile = useIsMobile();
  const reduce = useReducedMotion() ?? false;
  const generatedId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const desktopOpen = open ?? internalOpen;
  const mobileOpen = openMobile ?? internalOpenMobile;

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (open === undefined) {
        setInternalOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [onOpenChange, open]
  );

  const setOpenMobile = useCallback(
    (nextOpen: boolean) => {
      if (openMobile === undefined) {
        setInternalOpenMobile(nextOpen);
      }
      onOpenMobileChange?.(nextOpen);
    },
    [onOpenMobileChange, openMobile]
  );

  const toggleSidebar = useCallback(() => {
    if (isMobile) {
      setOpenMobile(!mobileOpen);
    } else {
      setOpen(!desktopOpen);
    }
  }, [desktopOpen, isMobile, mobileOpen, setOpen, setOpenMobile]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === SIDEBAR_KEYBOARD_SHORTCUT &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        toggleSidebar();
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [toggleSidebar]);

  const contextValue = useMemo(
    () => ({
      isMobile,
      layoutId: `${generatedId}-active`,
      open: desktopOpen,
      openMobile: mobileOpen,
      reduce,
      setOpen,
      setOpenMobile,
      state: desktopOpen ? ("expanded" as const) : ("collapsed" as const),
      toggleSidebar,
      triggerRef,
      t,
    }),
    [
      isMobile,
      generatedId,
      desktopOpen,
      mobileOpen,
      reduce,
      setOpen,
      setOpenMobile,
      toggleSidebar,
      t,
    ]
  );

  return (
    <AnimatedSidebarContext.Provider value={contextValue}>
      <div
        {...props}
        data-slot="sidebar-wrapper"
        data-state={desktopOpen ? "expanded" : "collapsed"}
        style={{
          "--sidebar-width": "16rem",
          "--sidebar-width-icon": "4.25rem",
          "--sidebar-width-mobile": "18rem",
          ...style,
        }}
        className={cn(
          "group/sidebar-wrapper flex min-h-svh w-full min-w-0",
          className
        )}
      >
        {children}
      </div>
    </AnimatedSidebarContext.Provider>
  );
}

export interface AnimatedSidebarProps extends Omit<
  HTMLMotionProps<"aside">,
  "children"
> {
  children?: ReactNode;
  /** Which edge of the layout the sidebar sits on. Default: "left" */
  side?: SidebarSide;
  /** Panel style: bordered edge, floating card, or inset card. Default: "sidebar" */
  variant?: SidebarVariant;
  /** How it collapses: to an icon rail, fully off canvas, or never. Default: "icon" */
  collapsible?: SidebarCollapsible;
  /** Accessible name for the sidebar landmark. Default: "Sidebar" */
  ariaLabel?: string;
  /** Classes merged onto the inner panel that holds the content. */
  panelClassName?: string;
}

export function AnimatedSidebar({
  side = "left",
  variant = "sidebar",
  collapsible = "icon",
  ariaLabel: ariaLabelProp,
  children,
  className,
  panelClassName,
  style,
  ref: forwardedRef,
  ...props
}: AnimatedSidebarProps & { ref?: Ref<HTMLElement> }) {
  const context = useAnimatedSidebar();
  const ariaLabel = ariaLabelProp ?? context.t("label");
  const collapsed = collapsible !== "none" && !context.open;
  const offcanvas = collapsed && collapsible === "offcanvas";
  const width = panelWidth(collapsed, offcanvas);
  const panelContext = useMemo(
    () => ({ collapsed, collapsible, side }),
    [collapsed, collapsible, side]
  );

  if (context.isMobile) {
    return (
      <MobileSidebar ariaLabel={ariaLabel} className={className} side={side}>
        {children}
      </MobileSidebar>
    );
  }

  return (
    <motion.aside
      {...props}
      ref={forwardedRef}
      initial={false}
      aria-label={ariaLabel}
      data-slot="sidebar"
      data-state={collapsed ? "collapsed" : "expanded"}
      data-collapsible={collapsible}
      data-variant={variant}
      data-side={side}
      animate={{ width }}
      transition={context.reduce ? { duration: 0 } : SIDEBAR_MORPH_TRANSITION}
      style={style}
      className={cn(
        "group/sidebar relative hidden h-auto shrink-0 will-change-[width] md:block",
        "peer",
        side === "right" && "order-last",
        className
      )}
    >
      <motion.div
        initial={false}
        animate={{
          opacity: offcanvas ? 0 : 1,
          x: offcanvasX(offcanvas, side),
        }}
        transition={context.reduce ? REDUCED_TRANSITION : PANEL_TRANSITION}
        className={cn(
          "bg-background sticky top-0 flex h-svh w-full flex-col overflow-hidden",
          collapsible === "offcanvas" && "w-[var(--sidebar-width)]",
          variantClass(variant, side),
          panelClassName
        )}
      >
        <AnimatedSidebarPanelContext.Provider value={panelContext}>
          {children}
        </AnimatedSidebarPanelContext.Provider>
      </motion.div>
    </motion.aside>
  );
}

export type AnimatedSidebarTriggerProps =
  ButtonHTMLAttributes<HTMLButtonElement>;

export function AnimatedSidebarTrigger({
  className,
  onClick,
  type = "button",
  ref: forwardedRef,
  ...props
}: AnimatedSidebarTriggerProps & { ref?: Ref<HTMLButtonElement> }) {
  const context = useAnimatedSidebar();
  const expanded = context.isMobile ? context.openMobile : context.open;
  const { triggerRef } = context;

  return (
    <button
      {...props}
      ref={(node) => {
        triggerRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      }}
      // oxlint-disable-next-line react/button-has-type -- `type` defaults to "button"; callers may make it a submit.
      type={type}
      aria-label={props["aria-label"] ?? context.t("toggle")}
      aria-expanded={expanded}
      data-slot="sidebar-trigger"
      data-state={expanded ? "expanded" : "collapsed"}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          context.toggleSidebar();
        }
      }}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full outline-none",
        "focus-visible:ring-ring focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2",
        className
      )}
    />
  );
}

export type AnimatedSidebarCloseProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function AnimatedSidebarClose({
  className,
  onClick,
  type = "button",
  ref: forwardedRef,
  ...props
}: AnimatedSidebarCloseProps & { ref?: Ref<HTMLButtonElement> }) {
  const context = useAnimatedSidebar();

  return (
    <button
      {...props}
      ref={forwardedRef}
      // oxlint-disable-next-line react/button-has-type -- `type` defaults to "button"; callers may make it a submit.
      type={type}
      aria-label={props["aria-label"] ?? context.t("close")}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) {
          return;
        }
        if (context.isMobile) {
          context.setOpenMobile(false);
        } else {
          context.setOpen(false);
        }
      }}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full outline-none",
        "focus-visible:ring-ring focus-visible:ring-2",
        className
      )}
    />
  );
}

export type AnimatedSidebarRailProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function AnimatedSidebarRail({
  className,
  onClick,
  type = "button",
  ref: forwardedRef,
  ...props
}: AnimatedSidebarRailProps & { ref?: Ref<HTMLButtonElement> }) {
  const context = useAnimatedSidebar();
  const panel = useAnimatedSidebarPanel();

  return (
    <button
      {...props}
      ref={forwardedRef}
      // oxlint-disable-next-line react/button-has-type -- `type` defaults to "button"; callers may make it a submit.
      type={type}
      data-side={panel.side}
      aria-label={props["aria-label"] ?? context.t("toggle")}
      title={context.t("toggle")}
      tabIndex={-1}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          context.toggleSidebar();
        }
      }}
      className={cn(
        "absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 outline-none md:block",
        "hover:after:bg-border after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-transparent after:transition-colors",
        "data-[side=left]:left-full data-[side=right]:right-0 data-[side=right]:translate-x-1/2",
        className
      )}
    />
  );
}

export type AnimatedSidebarInsetProps = HTMLMotionProps<"main">;

export function AnimatedSidebarInset({
  className,
  ref: forwardedRef,
  ...props
}: AnimatedSidebarInsetProps & { ref?: Ref<HTMLElement> }) {
  return (
    <motion.main
      {...props}
      ref={forwardedRef}
      data-slot="sidebar-inset"
      className={cn(
        "bg-background relative flex min-h-svh min-w-0 flex-1 flex-col",
        "md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-2xl md:peer-data-[variant=inset]:shadow-sm",
        className
      )}
    />
  );
}

export function AnimatedSidebarHeader({
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      {...props}
      ref={forwardedRef}
      data-slot="sidebar-header"
      className={cn("flex shrink-0 flex-col gap-2 p-3", className)}
    />
  );
}

export function AnimatedSidebarContent({
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      {...props}
      ref={forwardedRef}
      data-slot="sidebar-content"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-2",
        className
      )}
    />
  );
}

export function AnimatedSidebarFooter({
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      {...props}
      ref={forwardedRef}
      data-slot="sidebar-footer"
      className={cn(
        "border-border flex shrink-0 flex-col gap-2 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
        className
      )}
    />
  );
}

export function AnimatedSidebarGroup({
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      {...props}
      ref={forwardedRef}
      data-slot="sidebar-group"
      className={cn("flex w-full min-w-0 flex-col px-1 py-1.5", className)}
    />
  );
}

export function AnimatedSidebarGroupLabel({
  children,
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  const { collapsed } = useAnimatedSidebarPanel();

  return (
    <div
      {...props}
      ref={forwardedRef}
      aria-hidden={collapsed}
      data-slot="sidebar-group-label"
      className={cn(
        "text-muted-foreground mb-1 h-7 overflow-hidden px-2 text-[11px] font-medium tracking-[0.14em] uppercase transition-opacity",
        collapsed ? "opacity-0" : "opacity-100",
        className
      )}
    >
      {children}
    </div>
  );
}

export function AnimatedSidebarGroupContent({
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> }) {
  return (
    <div
      {...props}
      ref={forwardedRef}
      data-slot="sidebar-group-content"
      className={cn("w-full min-w-0", className)}
    />
  );
}

export function AnimatedSidebarMenu({
  children,
  className,
  ref: forwardedRef,
  ...props
}: HTMLAttributes<HTMLUListElement> & { ref?: Ref<HTMLUListElement> }) {
  return (
    <SharedLayoutBg
      {...props}
      ref={forwardedRef as React.Ref<HTMLElement>}
      as="ul"
      inset={0}
      pillClassName="rounded-full bg-muted/70"
      pillContainerClassName="inset-y-auto top-0 h-9"
      data-slot="sidebar-menu"
      className={cn(
        "flex w-full min-w-0 list-none flex-col gap-0.5",
        className
      )}
    >
      {children}
    </SharedLayoutBg>
  );
}

export function AnimatedSidebarMenuItem({
  className,
  ref: forwardedRef,
  ...props
}: HTMLMotionProps<"li"> & { ref?: Ref<HTMLLIElement> }) {
  return (
    <motion.li
      {...props}
      ref={forwardedRef}
      layout="position"
      transition={SPRING_LAYOUT}
      data-slot="sidebar-menu-item"
      className={cn("relative", className)}
    />
  );
}

export interface AnimatedSidebarMenuSubProps extends Omit<
  HTMLMotionProps<"ul">,
  "children"
> {
  /** Shows the submenu. It stays hidden while the sidebar is collapsed. */
  open: boolean;
  children?: ReactNode;
}

export function AnimatedSidebarMenuSub({
  open,
  children,
  className,
  ref: forwardedRef,
  ...props
}: AnimatedSidebarMenuSubProps & { ref?: Ref<HTMLUListElement> }) {
  const context = useAnimatedSidebar();
  const panel = useAnimatedSidebarPanel();

  return (
    <AnimatePresence initial={false} mode="popLayout">
      {open && !panel.collapsed ? (
        <motion.ul
          {...props}
          ref={forwardedRef}
          key="sidebar-submenu"
          variants={context.reduce ? undefined : SUBMENU_VARIANTS}
          initial={context.reduce ? false : "closed"}
          animate={context.reduce ? { opacity: 1 } : "open"}
          exit={context.reduce ? { opacity: 0 } : "closed"}
          transition={context.reduce ? { duration: 0.12 } : undefined}
          data-slot="sidebar-menu-sub"
          className={cn(
            "border-border relative mt-1 ml-5 flex min-w-0 flex-col gap-0.5 border-l pl-3",
            className
          )}
        >
          {children}
        </motion.ul>
      ) : null}
    </AnimatePresence>
  );
}

export function AnimatedSidebarMenuSubItem({
  className,
  ref: forwardedRef,
  ...props
}: HTMLMotionProps<"li"> & { ref?: Ref<HTMLLIElement> }) {
  return (
    <motion.li
      {...props}
      ref={forwardedRef}
      variants={SUBMENU_ITEM_VARIANTS}
      data-slot="sidebar-menu-sub-item"
      className={cn("relative min-w-0", className)}
    />
  );
}

function panelWidth(collapsed: boolean, offcanvas: boolean) {
  if (offcanvas) {
    return "0px";
  }
  return collapsed ? "var(--sidebar-width-icon)" : "var(--sidebar-width)";
}

function offcanvasX(offcanvas: boolean, side: SidebarSide) {
  if (!offcanvas) {
    return "0%";
  }
  return side === "left" ? "-100%" : "100%";
}

const VARIANT_PANEL_CLASS: Record<SidebarVariant, string> = {
  sidebar: "border-border",
  floating:
    "border-border m-2 h-[calc(100svh-1rem)] rounded-2xl border shadow-sm",
  inset: "m-2 h-[calc(100svh-1rem)] rounded-2xl",
};

function variantClass(variant: SidebarVariant, side: SidebarSide) {
  if (variant !== "sidebar") {
    return VARIANT_PANEL_CLASS[variant];
  }
  return cn(
    VARIANT_PANEL_CLASS.sidebar,
    side === "left" ? "border-r" : "border-l"
  );
}
