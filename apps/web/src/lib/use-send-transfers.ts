import { useEffect, useRef, useState } from "react";

import { createFileTransfer, createTextTransfer } from "#/lib/api.ts";
import type { Peer, Transfer } from "#/lib/api.ts";
import { attempt } from "#/lib/attempt.ts";
import { maxFileBytes } from "#/lib/config.ts";
import { defaultExpiration } from "#/lib/expiration-options.ts";
import { beginFileTransfer } from "#/lib/file-transfers.ts";
import { island } from "#/lib/island.ts";
import { withPreparedFile } from "#/lib/large-secrets.ts";
import { formatBytes } from "#/lib/media.ts";
import { maxSecretFileBytes } from "#/lib/secret-format.ts";
import { prepareText } from "#/lib/secrets.ts";
import { sendBatch } from "#/lib/send-batch.ts";
import { uploadFile } from "#/lib/upload.ts";

type Recipient = Pick<Peer, "id" | "display_name" | "public_key">;

export type FileSendStatus = "queued" | "sending" | "sent" | "failed";

export interface FileSendProgress {
  status: FileSendStatus;
  ratio: number;
  error?: string;
}

interface TaskProgress extends FileSendProgress {
  file: File;
}

const fileConcurrency = 3;
const encryptShare = 0.2;

export const summarizeFileProgress = (tasks: Iterable<TaskProgress>) => {
  const grouped = new Map<File, TaskProgress[]>();
  for (const task of tasks) {
    grouped.set(task.file, [...(grouped.get(task.file) ?? []), task]);
  }
  const files = new Map<File, FileSendProgress>();
  let done = 0;
  let total = 0;
  for (const [file, copies] of grouped) {
    const ratio =
      copies.reduce((sum, copy) => sum + copy.ratio, 0) / copies.length;
    const failed = copies.find((copy) => copy.status === "failed");
    files.set(file, {
      status: fileStatus(copies),
      ratio,
      error: failed?.error,
    });
    const weight = Math.max(file.size, 1) * copies.length;
    done += ratio * weight;
    total += weight;
  }
  return { files, overall: total === 0 ? 0 : done / total };
};

const fileStatus = (copies: TaskProgress[]): FileSendStatus => {
  if (copies.every((copy) => copy.status === "sent")) {
    return "sent";
  }
  const started = copies.some(
    (copy) => copy.status === "sending" || copy.status === "sent"
  );
  if (copies.some((copy) => copy.status === "sending")) {
    return "sending";
  }
  if (copies.some((copy) => copy.status === "failed")) {
    return "failed";
  }
  return started ? "sending" : "queued";
};

export function useSendTransfers({
  token,
  recipients,
  groupId,
  onTransfer,
}: {
  token: string;
  recipients: Recipient[];
  groupId?: string;
  onTransfer: (transfer: Transfer) => void;
}) {
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [fileProgress, setFileProgress] = useState<
    ReadonlyMap<File, FileSendProgress>
  >(() => new Map());
  const tasks = useRef(new Map<string, TaskProgress>());
  const upload = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const batch = useRef<{
    key: string;
    files?: File[];
    completed: Set<string>;
  } | null>(null);
  useEffect(() => () => upload.current?.abort(), []);

  const begin = (key: string, files?: File[]) => {
    if (busy.current) {
      return null;
    }
    if (recipients.length === 0) {
      throw new Error("Add another participant before sending.");
    }
    const missing = recipients.filter((recipient) => !recipient.public_key);
    if (missing.length > 0) {
      throw new Error(
        `Ask ${missing.map((recipient) => recipient.display_name).join(", ")} to reload Phemera before sending.`
      );
    }
    if (
      !batch.current ||
      batch.current.key !== key ||
      (files && !sameFiles(files, batch.current.files))
    ) {
      batch.current = { key, files, completed: new Set() };
    }
    busy.current = true;
    setSending(true);
    return batch.current.completed;
  };

  const finish = () => {
    busy.current = false;
    upload.current = null;
    setSending(false);
    setProgress(null);
  };

  const publishProgress = () => {
    const summary = summarizeFileProgress(tasks.current.values());
    setFileProgress(summary.files);
    setProgress(summary.overall);
  };

  const track = (id: string, update: Partial<FileSendProgress>) => {
    const task = tasks.current.get(id);
    if (task) {
      tasks.current.set(id, { ...task, ...update });
      publishProgress();
    }
  };

  const sent = (transfer: Transfer, recipient: Recipient) => {
    onTransfer(transfer);
    island.sent({ transfer, peerName: recipient.display_name });
  };

  const sendText = async (body: string, expiration = defaultExpiration) => {
    const key = JSON.stringify([
      groupId,
      recipients.map((recipient) => recipient.id),
      body,
      expiration,
    ]);
    const completed = begin(key);
    if (!completed) {
      return false;
    }
    return await attempt(
      async () => {
        await sendBatch(
          recipients.map((recipient) => ({
            id: recipient.id,
            label: recipient.display_name,
            send: async () => {
              const prepared = await prepareText(body, {
                recipientPublicKey: recipientKey(recipient),
              });
              await attempt(
                async () => {
                  const created = await createTextTransfer(token, {
                    recipientId: recipient.id,
                    groupId,
                    expiration,
                    body: prepared.body,
                    secret: prepared.secret,
                  });
                  sent(created.transfer, recipient);
                },
                {
                  onSettled: () => {
                    prepared.masterKey?.fill(0);
                  },
                }
              );
            },
          })),
          completed
        );
        batch.current = null;
        return true;
      },
      {
        onSettled: () => {
          finish();
        },
      }
    );
  };

  const sendFiles = async (files: File[], expiration = defaultExpiration) => {
    if (files.length === 0) {
      return false;
    }
    if (files.some((file) => file.size > maxFileBytes)) {
      throw new Error(
        `Each file must be ${formatBytes(maxFileBytes)} or smaller.`
      );
    }
    const key = JSON.stringify([
      groupId,
      recipients.map((recipient) => recipient.id),
      "files",
      expiration,
    ]);
    const completed = begin(key, files);
    if (!completed) {
      return false;
    }
    const controller = new AbortController();
    upload.current = controller;
    const copies = files.flatMap((file, index) =>
      recipients.map((recipient) => ({
        id: `${index}:${recipient.id}`,
        file,
        recipient,
      }))
    );
    tasks.current = new Map(
      copies.map(({ id, file }) => [
        id,
        completed.has(id)
          ? { file, status: "sent", ratio: 1 }
          : { file, status: "queued", ratio: 0 },
      ])
    );
    publishProgress();
    return await attempt(
      async () => {
        await sendBatch(
          copies.map(({ id, file, recipient }) => ({
            id,
            label: `${file.name} → ${recipient.display_name}`,
            bytes: file.size,
            staged: file.size > maxSecretFileBytes,
            send: async () => {
              const transfer = beginFileTransfer({
                direction: "upload",
                name: `${file.name} → ${recipient.display_name}`,
                totalBytes: file.size,
                phase: "Encrypting",
                onCancel: () => controller.abort(),
              });
              track(id, { status: "sending", ratio: 0, error: undefined });
              try {
                await withPreparedFile(
                  file,
                  { recipientPublicKey: recipientKey(recipient) },
                  async (prepared) => {
                    const uploadPhase = `Uploading to ${recipient.display_name}`;
                    track(id, { ratio: encryptShare });
                    transfer.update(uploadPhase, 0, prepared.file.size);
                    const created = await createFileTransfer(token, {
                      recipientId: recipient.id,
                      groupId,
                      expiration,
                      filename: prepared.file.name,
                      byteSize: prepared.file.size,
                      contentType:
                        prepared.file.type || "application/octet-stream",
                      secret: prepared.secret,
                    });
                    const result = await uploadFile(
                      token,
                      created.transfer.id,
                      created.upload,
                      prepared.file,
                      (ratio) => {
                        track(id, {
                          ratio: encryptShare + (1 - encryptShare) * ratio,
                        });
                        transfer.update(uploadPhase, ratio, prepared.file.size);
                      },
                      controller.signal,
                      undefined,
                      prepared.signals
                    );
                    sent(result.transfer, recipient);
                  },
                  controller.signal,
                  (ratio) => {
                    track(id, { ratio: encryptShare * ratio });
                    transfer.update("Encrypting", ratio, file.size);
                  }
                );
                transfer.done();
                track(id, { status: "sent", ratio: 1 });
              } catch (error) {
                if (controller.signal.aborted) {
                  transfer.cancel();
                  track(id, { status: "queued", ratio: 0 });
                } else {
                  transfer.fail();
                  track(id, {
                    status: "failed",
                    error:
                      error instanceof Error ? error.message : "Could not send",
                  });
                }
                throw error;
              }
            },
          })),
          completed,
          controller.signal,
          { concurrency: fileConcurrency, memoryBytes: maxSecretFileBytes }
        );
        batch.current = null;
        return true;
      },
      {
        onSettled: () => {
          finish();
        },
      }
    );
  };

  return {
    sending,
    progress,
    fileProgress,
    sendText,
    sendFiles,
    cancel: () => upload.current?.abort(),
  };
}

function sameFiles(files: File[], previous: File[] | undefined) {
  return (
    files.length === previous?.length &&
    files.every((file, index) => file === previous[index])
  );
}

function recipientKey(recipient: Recipient) {
  if (!recipient.public_key) {
    throw new Error(
      `Ask ${recipient.display_name} to reload Phemera before sending.`
    );
  }
  return recipient.public_key;
}
