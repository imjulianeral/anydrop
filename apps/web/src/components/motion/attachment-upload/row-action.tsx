"use client";

import { AlertCircle, Check, LoaderCircle, RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";

import { Tooltip } from "#/components/motion/tooltip.tsx";
import { SPRING_PRESS } from "#/lib/ease.ts";

import type { Translate } from "./messages";
import { ITEM_TRANSITION } from "./utils";

export type RowActionState =
  | "idle"
  | "uploading"
  | "complete"
  | "failed"
  | "removing";

export function RowAction({
  label,
  onClick,
  state,
  retryable = false,
  reduce = false,
  t,
}: {
  label: string;
  t: Translate;
  onClick: () => void;
  state: RowActionState;
  retryable?: boolean;
  reduce?: boolean;
}) {
  if (state === "uploading") {
    return <span aria-hidden="true" className="size-9 shrink-0" />;
  }

  if (state === "complete") {
    return (
      <Tooltip content={t("uploadComplete")} side="top" delay={100}>
        <motion.output
          aria-live="polite"
          aria-label={t("uploadCompleteFor", { name: label })}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.75 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={ITEM_TRANSITION}
          className="text-success grid size-9 shrink-0 place-items-center rounded-full"
        >
          <Check className="size-4" />
        </motion.output>
      </Tooltip>
    );
  }

  if (state === "removing") {
    return (
      <Tooltip content={t("removingAttachment")} side="top" delay={100}>
        <output
          aria-live="polite"
          aria-label={t("removing", { name: label })}
          className="text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full"
        >
          <motion.span
            animate={reduce ? undefined : { rotate: 360 }}
            transition={{
              duration: 0.7,
              ease: "linear",
              repeat: Infinity,
            }}
            className="grid place-items-center"
          >
            <LoaderCircle className="size-4" />
          </motion.span>
        </output>
      </Tooltip>
    );
  }

  if (state === "failed") {
    if (!retryable) {
      return (
        <Tooltip content={t("uploadFailed")} side="top" delay={100}>
          <output
            aria-live="polite"
            aria-label={t("uploadFailedFor", { name: label })}
            className="text-destructive grid size-9 shrink-0 place-items-center rounded-full"
          >
            <AlertCircle className="size-4" />
          </output>
        </Tooltip>
      );
    }

    return (
      <Tooltip content={t("retryUpload")} side="top" delay={100}>
        <motion.button
          type="button"
          aria-label={t("retry", { name: label })}
          onClick={onClick}
          whileTap={reduce ? undefined : { scale: 0.92 }}
          transition={SPRING_PRESS}
          className="text-destructive hover:bg-destructive/10 focus-visible:ring-ring grid size-9 shrink-0 place-items-center rounded-full transition-colors outline-none focus-visible:ring-2"
        >
          <RotateCcw className="size-4" />
        </motion.button>
      </Tooltip>
    );
  }

  return (
    <Tooltip content={t("removeAttachment")} side="top" delay={100}>
      <motion.button
        type="button"
        aria-label={t("remove", { name: label })}
        onClick={onClick}
        whileTap={reduce ? undefined : { scale: 0.92 }}
        transition={SPRING_PRESS}
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring grid size-9 shrink-0 place-items-center rounded-full transition-colors outline-none focus-visible:ring-2"
      >
        <X className="size-4" />
      </motion.button>
    </Tooltip>
  );
}
