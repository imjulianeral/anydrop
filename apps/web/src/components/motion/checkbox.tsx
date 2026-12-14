"use client";
// beui.dev/components/motion/checkbox

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import type { ReactNode } from "react";

import { EASE_OUT, SPRING_PRESS } from "#/lib/ease.ts";
import { useMessages } from "#/lib/i18n.tsx";
import { cn } from "#/lib/utils.ts";

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const checkboxMessages = {
  checked: "Selected",
  indeterminate: "Partially selected",
};

export type CheckboxMessages = typeof checkboxMessages;

const CHECK_PATH = "M5 13l4 4L19 7";
const INDETERMINATE_PATH = "M6 12h12";

export interface CheckboxProps {
  /** Whether the box is checked. */
  checked: boolean;
  /** Called with the new state when the box is toggled. */
  onCheckedChange: (checked: boolean) => void;
  /** Blocks toggling and dims the control. */
  disabled?: boolean;
  /** Shows a dash for a partly selected group. Announced as mixed. */
  indeterminate?: boolean;
  /** Visible text beside the box, also its accessible name. */
  label?: string;
  /** Supporting text under the label, announced as the description rather than the name. */
  description?: string;
  /** Classes merged onto the root label element. */
  className?: string;
  /** Id for the checkbox button. Generated when omitted. */
  id?: string;
  /** Accessible name when there is no visible label. */
  "aria-label"?: string;
  /** Associates an external message (e.g. a form error) with the control. */
  "aria-describedby"?: string;
  /** Override any built-in string. */
  labels?: Partial<CheckboxMessages>;
}

export function Checkbox({
  checked,
  onCheckedChange,
  disabled,
  indeterminate,
  label,
  description,
  className,
  id: idProp,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  labels,
}: CheckboxProps) {
  const t = useMessages("checkbox", checkboxMessages, labels);
  const autoId = useId();
  const id = idProp ?? autoId;
  const reduce = useReducedMotion();
  const showMark = checked || indeterminate;
  const descriptionId = description ? `${id}-description` : undefined;
  // The wrapping <label> would fold the description into the name, so name from the label text alone.
  const labelId =
    description && label && !ariaLabel ? `${id}-label` : undefined;
  const describedBy =
    [ariaDescribedBy, descriptionId].filter(Boolean).join(" ") || undefined;

  return (
    <label
      htmlFor={id}
      className={cn(
        "inline-flex gap-3",
        description ? "items-start" : "items-center",
        disabled ? "cursor-not-allowed" : "cursor-pointer",
        className
      )}
    >
      <motion.button
        id={id}
        type="button"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A custom animated checkbox built on a button.
        role="checkbox"
        aria-checked={indeterminate ? "mixed" : checked}
        aria-label={ariaLabel}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => !disabled && onCheckedChange(!checked)}
        whileTap={reduce || disabled ? undefined : { scale: 0.92 }}
        transition={SPRING_PRESS}
        data-state={checkState(checked, indeterminate)}
        className={cn(
          "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors duration-200 outline-none",
          "focus-visible:ring-ring focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2",
          "disabled:cursor-not-allowed disabled:opacity-60",
          showMark
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground/50 bg-background hover:border-muted-foreground"
        )}
      >
        <AnimatePresence initial={false}>
          {showMark ? (
            <CheckMark
              key={indeterminate ? "indeterminate" : "checked"}
              indeterminate={Boolean(indeterminate)}
              reduce={Boolean(reduce)}
              title={t(indeterminate ? "indeterminate" : "checked")}
            />
          ) : null}
        </AnimatePresence>
      </motion.button>
      <CheckboxText
        label={label}
        labelId={labelId}
        description={description}
        descriptionId={descriptionId}
        disabled={disabled}
      />
    </label>
  );
}

function CheckboxText({
  label,
  labelId,
  description,
  descriptionId,
  disabled,
}: {
  label: ReactNode;
  labelId: string | undefined;
  description: ReactNode;
  descriptionId: string | undefined;
  disabled: boolean | undefined;
}) {
  if (!(label || description)) {
    return null;
  }
  return (
    <span
      className={cn(
        "flex min-w-0 flex-col gap-0.5 select-none",
        disabled && "opacity-60"
      )}
    >
      {label ? (
        <span
          id={labelId}
          // Geist sits low in a 20px line; a 16px line lifts the text onto the control.
          className={cn("text-foreground text-sm", description && "leading-4")}
        >
          {label}
        </span>
      ) : null}
      {description ? (
        <span id={descriptionId} className="text-muted-foreground text-xs">
          {description}
        </span>
      ) : null}
    </span>
  );
}

function checkState(checked: boolean, indeterminate?: boolean) {
  if (checked) {
    return "checked";
  }
  return indeterminate ? "indeterminate" : "unchecked";
}

function CheckMark({
  indeterminate,
  reduce,
  title,
}: {
  indeterminate: boolean;
  reduce: boolean;
  title: string;
}) {
  return (
    <motion.svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.5 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1 }}
      exit={
        reduce
          ? { opacity: 0 }
          : { opacity: 0, scale: 0.5, filter: "blur(4px)" }
      }
      transition={reduce ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT }}
      aria-hidden
    >
      <title>{title}</title>
      <motion.path
        d={indeterminate ? INDETERMINATE_PATH : CHECK_PATH}
        initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={
          reduce
            ? { duration: 0 }
            : {
                duration: indeterminate ? 0.2 : 0.3,
                ease: EASE_OUT,
                delay: 0.04,
              }
        }
      />
    </motion.svg>
  );
}
