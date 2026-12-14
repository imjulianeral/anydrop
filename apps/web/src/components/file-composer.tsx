import { useRef, useState } from "react";

import { ExpirationOptions } from "#/components/expiration-options.tsx";
import { AttachmentUpload } from "#/components/motion/attachment-upload.tsx";
import type {
  AttachmentUploadItem,
  AttachmentUploadKind,
  AttachmentUploadStatus,
} from "#/components/motion/attachment-upload.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import type { ButtonState } from "#/components/motion/button/stateful.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { attempt } from "#/lib/attempt.ts";
import { maxFileBytes } from "#/lib/config.ts";
import { defaultExpiration } from "#/lib/expiration-options.ts";
import type { ExpirationOptions as ExpirationSettings } from "#/lib/expiration-options.ts";
import { island } from "#/lib/island.ts";
import type {
  FileSendProgress,
  FileSendStatus,
} from "#/lib/use-send-transfers.ts";

const maxComposerFiles = 1000;

const rowStatus: Record<FileSendStatus, AttachmentUploadStatus> = {
  queued: "idle",
  sending: "uploading",
  sent: "complete",
  failed: "failed",
};

export function FileComposer({
  files,
  sending,
  onClose,
  onSend,
  onCancel,
  progress,
  fileProgress,
}: {
  files: File[];
  sending: boolean;
  onClose: () => void;
  onSend: (files: File[], expiration?: ExpirationSettings) => Promise<boolean>;
  onCancel: () => void;
  progress: number | null;
  fileProgress: ReadonlyMap<File, FileSendProgress>;
}) {
  const [expiration, setExpiration] = useState(defaultExpiration);
  const [attachments, setAttachments] = useState<AttachmentUploadItem[]>(() =>
    files.map((file, index) => ({
      id: `${file.name}-${file.lastModified}-${index}`,
      name: file.name,
      kind: attachmentKind(file.type),
      size: file.size,
      file,
    }))
  );
  const [sent, setSent] = useState(false);
  const sendingClick = useRef(false);
  const selectedFiles = attachments.flatMap((item) =>
    item.file ? [item.file] : []
  );
  const rows = attachments.map((item) => withSendProgress(item, fileProgress));
  const sentCount = selectedFiles.filter(
    (file) => fileProgress.get(file)?.status === "sent"
  ).length;
  const anyFailed = selectedFiles.some(
    (file) => fileProgress.get(file)?.status === "failed"
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending) {
          onClose();
        }
      }}
    >
      <DialogContent
        surface="background"
        className="max-h-[calc(100dvh-2rem)] min-w-0 grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto"
      >
        <DialogHeader className="min-w-0">
          <DialogTitle>
            Share {selectedFiles.length === 1 ? "a file" : "files"}
          </DialogTitle>
          <DialogDescription className="break-all">
            {selectedFiles.length > 0
              ? selectedFiles.map((file) => file.name).join(", ")
              : "Choose files to share with this device or group."}
          </DialogDescription>
        </DialogHeader>
        <div className="max-w-full min-w-0" inert={sending}>
          <AttachmentUpload
            className="max-w-full min-w-0"
            value={rows}
            onValueChange={(next) =>
              setAttachments(next.map((item) => withoutSendProgress(item)))
            }
            maxFiles={maxComposerFiles}
            maxFileSize={maxFileBytes}
            disabled={sending}
            title="Choose or drop files"
            description="Add files to share"
            attachmentsLabel="Selected files"
            classNames={{ dropzone: "min-h-36 rounded-2xl" }}
            onFilesRejected={(rejected, reason) => {
              island.notice({
                title:
                  reason === "too-large" ? "File too large" : "Too many files",
                description: rejected.map((file) => file.name).join(", "),
                kind: "error",
              });
            }}
          />
        </div>
        <ExpirationOptions
          value={expiration}
          onChange={setExpiration}
          disabled={sending}
          kind="file"
        />
        <p className="text-muted-foreground text-sm">
          Files over 100 MiB need temporary disk space to send and a browser
          with file-save support to receive, such as desktop Chrome or Edge.
        </p>
        {sending ? (
          <output aria-live="polite" className="text-muted-foreground text-sm">
            {selectedFiles.length > 1
              ? `${sentCount} of ${selectedFiles.length} sent`
              : "Sending"}{" "}
            · {Math.round((progress ?? 0) * 100)}%
          </output>
        ) : null}
        <StatefulButton
          type="button"
          className="max-w-full min-w-0"
          state={sendState(sending, sent)}
          loadingText="Sending…"
          successText="Sent"
          disabled={selectedFiles.length === 0}
          onClick={async () => {
            if (sending || sendingClick.current) {
              return;
            }
            sendingClick.current = true;
            setSent(false);
            await attempt(
              async () => {
                const didSend = await onSend(selectedFiles, expiration);
                setSent(didSend);
              },
              {
                onError: (error) => {
                  setSent(false);
                  island.error("Could not send files", error);
                },
                onSettled: () => {
                  sendingClick.current = false;
                },
              }
            );
          }}
        >
          {anyFailed && !sending ? "Retry failed files" : "Send files"}
        </StatefulButton>
        {sending ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function withSendProgress(
  item: AttachmentUploadItem,
  fileProgress: ReadonlyMap<File, FileSendProgress>
): AttachmentUploadItem {
  const sent = item.file ? fileProgress.get(item.file) : undefined;
  if (!sent) {
    return item;
  }
  return {
    ...item,
    status: rowStatus[sent.status],
    progress: sent.ratio,
    error: sent.error,
  };
}

function withoutSendProgress({
  status: _status,
  progress: _progress,
  error: _error,
  ...item
}: AttachmentUploadItem): AttachmentUploadItem {
  return item;
}

function attachmentKind(type: string): AttachmentUploadKind {
  if (type.startsWith("image/")) {
    return "image";
  }
  if (type.startsWith("audio/")) {
    return "audio";
  }
  return "file";
}

function sendState(sending: boolean, sent: boolean): ButtonState {
  if (sending) {
    return "loading";
  }
  return sent ? "success" : "idle";
}
