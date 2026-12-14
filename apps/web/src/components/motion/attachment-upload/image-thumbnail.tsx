"use client";

import { FileImage } from "lucide-react";
import { motion } from "motion/react";

import { Tooltip } from "#/components/motion/tooltip.tsx";
import { SPRING_LAYOUT, SPRING_PRESS } from "#/lib/ease.ts";

import type { Translate } from "./messages";
import type { AttachmentUploadItem } from "./types";
import { imageSource } from "./utils";

export function ImageThumbnail({
  item,
  layoutId,
  onPreview,
  reduce,
  t,
}: {
  item: AttachmentUploadItem;
  layoutId?: string;
  onPreview: (item: AttachmentUploadItem) => void;
  reduce: boolean;
  t: Translate;
}) {
  const src = imageSource(item);

  if (!src) {
    return (
      <span
        aria-hidden="true"
        className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg"
      >
        <FileImage className="size-4" />
      </span>
    );
  }

  return (
    <Tooltip
      side="top"
      delay={160}
      className="rounded-2xl p-1 shadow-xl"
      content={
        <span className="block w-32">
          <img
            src={src}
            alt=""
            className="h-20 w-full rounded-xl object-cover"
          />
          <span className="text-muted-foreground block px-1 pt-1 pb-0.5 text-center text-[11px] font-medium">
            {t("clickToPreview")}
          </span>
        </span>
      }
    >
      <motion.button
        type="button"
        aria-label={t("preview", { name: item.name })}
        onClick={(event) => {
          event.currentTarget.blur();
          onPreview(item);
        }}
        whileTap={reduce ? undefined : { scale: 0.94 }}
        transition={SPRING_PRESS}
        className="group/image bg-muted ring-border/70 focus-visible:ring-ring relative size-9 shrink-0 overflow-hidden rounded-[10px] ring-1 outline-none focus-visible:ring-2"
      >
        <motion.img
          layoutId={layoutId}
          src={src}
          alt=""
          className="size-full object-cover"
          transition={{ layout: SPRING_LAYOUT }}
        />
      </motion.button>
    </Tooltip>
  );
}
