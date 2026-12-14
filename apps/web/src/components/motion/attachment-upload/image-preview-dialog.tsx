"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import { createPortal } from "react-dom";

import { EASE_OUT, SPRING_LAYOUT, SPRING_PRESS } from "#/lib/ease.ts";
import { useFocusTrap } from "#/lib/hooks/use-focus-trap.ts";
import { PresenceGate } from "#/lib/presence-gate.tsx";
import { useScrollLock } from "#/lib/scroll-lock.ts";

import type { Translate } from "./messages";
import type { AttachmentUploadItem } from "./types";
import { ITEM_TRANSITION, imageSource } from "./utils";

export function ImagePreviewDialog({
  item,
  layoutId,
  onClose,
  reduce,
  t,
}: {
  item: AttachmentUploadItem | null;
  layoutId?: string;
  onClose: () => void;
  reduce: boolean;
  t: Translate;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // The close button is the only stop, so Tab stays on it; Escape closes and
  // focus returns to the thumbnail that opened the preview.
  useFocusTrap(Boolean(item), panelRef, { onEscape: onClose });
  useScrollLock(Boolean(item));

  if (typeof document === "undefined") {
    return null;
  }

  const src = item ? imageSource(item) : undefined;
  const content =
    item && src ? (
      // The wrapper carries no box: both children are `fixed` and resolve
      // against the viewport themselves. The scrim spans the viewport edges but
      // paints a colour, and the layer that centres the image is inset off every
      // edge. `PresenceGate` releases interaction in the same commit that starts
      // the exit.
      <PresenceGate>
        {({ isPresent, gate }) => (
          <div
            inert={!isPresent}
            className="pointer-events-none fixed top-0 left-0 z-[10000] size-0"
          >
            <motion.button
              type="button"
              aria-label={t("closePreview")}
              tabIndex={-1}
              className="pointer-events-auto fixed inset-0 size-full cursor-default bg-black/45 backdrop-blur-xl"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: reduce ? 0.1 : 0.2, ease: EASE_OUT }}
              {...gate}
              onClick={onClose}
            />

            <div className="fixed inset-4 flex items-center justify-center sm:inset-8">
              <motion.div
                ref={panelRef}
                tabIndex={-1}
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A native <dialog> stays hidden unless opened imperatively; Motion drives this preview.
                role="dialog"
                aria-modal="true"
                aria-label={t("previewOf", { name: item.name })}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={ITEM_TRANSITION}
                {...gate}
                className="pointer-events-auto relative"
              >
                <motion.img
                  layoutId={reduce ? undefined : layoutId}
                  src={src}
                  alt={item.name}
                  className="max-h-[90vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
                  transition={{ layout: SPRING_LAYOUT }}
                />
                <motion.button
                  type="button"
                  aria-label={t("closePreview")}
                  onClick={onClose}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? undefined : { opacity: 0, scale: 0.8 }}
                  whileTap={reduce ? undefined : { scale: 0.92 }}
                  transition={SPRING_PRESS}
                  className="bg-background text-foreground ring-border/70 hover:bg-muted focus-visible:ring-ring absolute -top-3 -right-3 grid size-9 place-items-center rounded-full shadow-xl ring-1 transition-colors outline-none focus-visible:ring-2"
                >
                  <X className="size-4" />
                </motion.button>
              </motion.div>
            </div>
          </div>
        )}
      </PresenceGate>
    ) : null;

  return createPortal(
    reduce ? content : <AnimatePresence>{content}</AnimatePresence>,
    document.body
  );
}
