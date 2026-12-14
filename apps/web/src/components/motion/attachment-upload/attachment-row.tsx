"use client";

import {
  ExternalLink,
  FileImage,
  Link as LinkIcon,
  Mic,
  Paperclip,
  Pause,
  Play,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { EASE_OUT, SPRING_LAYOUT, SPRING_PRESS } from "#/lib/ease.ts";
import { useLocale } from "#/lib/i18n.tsx";
import { cn } from "#/lib/utils.ts";

import { ImageThumbnail } from "./image-thumbnail";
import type { Translate } from "./messages";
import { RowAction } from "./row-action";
import type { RowActionState } from "./row-action";
import type { AttachmentUploadItem, AttachmentUploadKind } from "./types";
import {
  formatBytes,
  formatDuration,
  ITEM_TRANSITION,
  UPLOAD_PROGRESS_MS,
} from "./utils";

const WAVEFORM_BARS = [
  18, 31, 24, 39, 30, 43, 27, 18, 9, 29, 38, 24, 34, 18, 26, 37, 21, 14, 7, 11,
  22, 35, 18, 26, 41, 29, 17, 33,
].map((height, index) => ({ id: `wave-${index}-${height}`, height }));

function AttachmentIcon({ kind }: { kind: AttachmentUploadKind }) {
  if (kind === "link") {
    return <LinkIcon className="size-4" />;
  }
  if (kind === "image") {
    return <FileImage className="size-4" />;
  }
  if (kind === "audio") {
    return <Mic className="size-4" />;
  }
  return <Paperclip className="size-4" />;
}

export function AttachmentRow({
  item,
  playing,
  uploading,
  uploadComplete,
  failed,
  removing,
  arrivalIndex,
  imageLayoutId,
  onAudioToggle,
  onImagePreview,
  onRemove,
  onRetry,
  reduce,
  className,
  t,
}: {
  item: AttachmentUploadItem;
  playing: boolean;
  uploading: boolean;
  uploadComplete: boolean;
  failed: boolean;
  removing: boolean;
  arrivalIndex: number;
  imageLayoutId?: string;
  onAudioToggle?: (item: AttachmentUploadItem) => void;
  onImagePreview: (item: AttachmentUploadItem) => void;
  onRemove: (item: AttachmentUploadItem) => void;
  onRetry?: (item: AttachmentUploadItem) => void;
  reduce: boolean;
  className?: string;
  t: Translate;
}) {
  const actionState = rowActionState({
    removing,
    uploading,
    uploadComplete,
    failed,
  });
  const showUploadProgress = uploading || uploadComplete;
  const tracked = uploading && item.progress !== undefined;
  const fill = tracked ? (item.progress ?? 0) : 1;
  const uploadProgress = (
    <motion.span
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- An animated fill behind the row; <progress> cannot render it.
      role="progressbar"
      aria-label={t("uploading", { name: item.name })}
      aria-valuemin={tracked ? 0 : undefined}
      aria-valuemax={tracked ? 100 : undefined}
      aria-valuenow={tracked ? Math.round(fill * 100) : undefined}
      className="bg-success/20 pointer-events-none absolute inset-0 -z-10 origin-left"
      initial={{ opacity: 1, scaleX: 0 }}
      animate={{ opacity: 1, scaleX: fill }}
      exit={reduce ? undefined : { opacity: 0 }}
      transition={{
        duration: uploadFillSeconds(reduce, tracked),
        ease: EASE_OUT,
      }}
    />
  );
  const visibleUploadProgress = showUploadProgress ? uploadProgress : null;

  return (
    <motion.li
      layout={!reduce}
      initial={rowInitial(reduce, arrivalIndex)}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduce ? undefined : { opacity: 0, y: -4 }}
      transition={rowTransition(reduce, arrivalIndex)}
      className={cn(
        "bg-muted/70 flex min-h-14 max-w-full min-w-0 items-center gap-1 rounded-2xl p-1",
        className
      )}
    >
      <div className="bg-background relative isolate flex min-w-0 flex-1 items-center gap-3 self-stretch overflow-hidden rounded-xl px-2 py-1">
        {failed ? (
          <span
            aria-hidden="true"
            className="bg-destructive/10 pointer-events-none absolute inset-0 -z-10"
          />
        ) : null}

        {item.kind === "image" ? (
          <ImageThumbnail
            item={item}
            layoutId={imageLayoutId}
            onPreview={onImagePreview}
            reduce={reduce}
            t={t}
          />
        ) : (
          <span
            aria-hidden="true"
            className="text-muted-foreground grid size-7 shrink-0 place-items-center"
          >
            <AttachmentIcon kind={item.kind} />
          </span>
        )}

        {item.kind === "audio" ? (
          <AudioControls
            item={item}
            playing={playing}
            reduce={reduce}
            onToggle={onAudioToggle}
            t={t}
          />
        ) : (
          <FileDetails item={item} failed={failed} t={t} />
        )}

        {reduce ? (
          visibleUploadProgress
        ) : (
          <AnimatePresence>{visibleUploadProgress}</AnimatePresence>
        )}
      </div>

      <RowAction
        label={item.name}
        onClick={() => {
          if (actionState === "failed") {
            onRetry?.(item);
            return;
          }
          onRemove(item);
        }}
        state={actionState}
        retryable={onRetry !== undefined}
        reduce={reduce}
        t={t}
      />
    </motion.li>
  );
}

function uploadFillSeconds(reduce: boolean, tracked: boolean) {
  if (reduce) {
    return 0.1;
  }
  // Real progress arrives often; a short tween keeps the fill from lagging.
  return tracked ? 0.2 : UPLOAD_PROGRESS_MS / 1000;
}

function rowActionState(flags: {
  removing: boolean;
  uploading: boolean;
  uploadComplete: boolean;
  failed: boolean;
}): RowActionState {
  if (flags.removing) {
    return "removing";
  }
  if (flags.uploading) {
    return "uploading";
  }
  if (flags.uploadComplete) {
    return "complete";
  }
  return flags.failed ? "failed" : "idle";
}

function rowInitial(reduce: boolean, arrivalIndex: number) {
  if (reduce) {
    return { opacity: 0 };
  }
  return arrivalIndex >= 0
    ? { opacity: 0, y: -16, scale: 0.985 }
    : { opacity: 0, y: 6 };
}

/** Rows that just arrived cascade in, one after another. */
function rowTransition(reduce: boolean, arrivalIndex: number) {
  if (reduce || arrivalIndex < 0) {
    return ITEM_TRANSITION;
  }
  const delay = Math.min(arrivalIndex, 5) * 0.055;
  return {
    ...SPRING_LAYOUT,
    delay,
    opacity: { duration: 0.16, ease: EASE_OUT, delay },
  };
}

function playbackProgress(item: AttachmentUploadItem) {
  if (!item.duration || item.duration <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (item.currentTime ?? 0) / item.duration));
}

function AudioControls({
  item,
  playing,
  reduce,
  onToggle,
  t,
}: {
  item: AttachmentUploadItem;
  playing: boolean;
  reduce: boolean;
  onToggle?: (item: AttachmentUploadItem) => void;
  t: Translate;
}) {
  const progress = playbackProgress(item);
  return (
    <>
      <span className="text-muted-foreground w-9 shrink-0 text-xs tabular-nums">
        {formatDuration(item.currentTime)}
      </span>
      <span
        aria-hidden="true"
        className="flex h-11 min-w-0 flex-1 items-center gap-[3px] overflow-hidden"
      >
        {WAVEFORM_BARS.map((bar, index) => (
          <motion.span
            key={bar.id}
            className={cn(
              "h-(--bar-height) w-[3px] shrink-0 rounded-full",
              index / WAVEFORM_BARS.length <= progress
                ? "bg-primary"
                : "bg-muted-foreground/35"
            )}
            style={{ "--bar-height": `${bar.height}px` }}
            animate={
              reduce || !playing ? undefined : { scaleY: [0.72, 1, 0.78] }
            }
            transition={{
              duration: 0.55,
              ease: EASE_OUT,
              repeat: Infinity,
              delay: index * 0.018,
            }}
          />
        ))}
      </span>
      <span className="text-muted-foreground w-9 shrink-0 text-right text-xs tabular-nums">
        {formatDuration(item.duration)}
      </span>
      <motion.button
        type="button"
        aria-label={t(playing ? "pause" : "play", { name: item.name })}
        onClick={() => onToggle?.(item)}
        whileTap={reduce ? undefined : { scale: 0.94 }}
        transition={SPRING_PRESS}
        className="bg-primary text-primary-foreground focus-visible:ring-ring focus-visible:ring-offset-background grid size-9 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={playing ? "pause" : "play"}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
            transition={ITEM_TRANSITION}
          >
            {playing ? (
              <Pause className="size-4 fill-current" />
            ) : (
              <Play className="size-4 translate-x-px fill-current" />
            )}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </>
  );
}

function FileDetails({
  item,
  failed,
  t,
}: {
  item: AttachmentUploadItem;
  failed: boolean;
  t: Translate;
}) {
  const { locale } = useLocale();
  const size = formatBytes(item.size, locale);
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="text-foreground block truncate text-sm font-medium">
          {item.name}
        </span>
        {failed ? (
          <span className="text-destructive block truncate text-[11px]">
            {item.error ?? t("uploadFailed")}
          </span>
        ) : null}
      </span>
      <span className="text-muted-foreground shrink-0 text-xs">
        {item.kind === "link" ? t("web") : size}
      </span>
      {item.kind === "link" && item.href ? (
        <a
          href={item.href}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={t("open", { name: item.name })}
          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring grid size-8 shrink-0 place-items-center rounded-full transition-colors outline-none focus-visible:ring-2"
        >
          <ExternalLink className="size-4" />
        </a>
      ) : null}
    </>
  );
}
