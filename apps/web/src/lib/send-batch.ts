export interface SendTask {
  id: string;
  label: string;
  bytes?: number;
  staged?: boolean;
  send: () => Promise<void>;
}

export interface SendBatchLimits {
  concurrency?: number;
  memoryBytes?: number;
}

export async function sendBatch(
  tasks: SendTask[],
  completed: Set<string>,
  signal?: AbortSignal,
  {
    concurrency = 1,
    memoryBytes = Number.POSITIVE_INFINITY,
  }: SendBatchLimits = {}
) {
  const failures: string[] = [];
  const queue = tasks.filter((task) => !completed.has(task.id));
  const running = new Set<Promise<void>>();
  let stagedRunning = false;
  let memoryInUse = 0;

  const fits = (task: SendTask) => {
    if (task.staged) {
      return !stagedRunning;
    }
    return memoryInUse === 0 || memoryInUse + (task.bytes ?? 0) <= memoryBytes;
  };

  const run = async (task: SendTask) => {
    const bytes = task.staged ? 0 : (task.bytes ?? 0);
    stagedRunning ||= task.staged === true;
    memoryInUse += bytes;
    try {
      await task.send();
      completed.add(task.id);
    } catch (error) {
      failures.push(
        `${task.label}: ${error instanceof Error ? error.message : "Could not send"}`
      );
    } finally {
      if (task.staged) {
        stagedRunning = false;
      }
      memoryInUse -= bytes;
    }
  };

  while (queue.length > 0) {
    if (signal?.aborted) {
      break;
    }
    const next =
      running.size < Math.max(1, concurrency) ? queue.findIndex(fits) : -1;
    if (next === -1) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Wait for a free slot.
      await Promise.race(running);
      continue;
    }
    const [task] = queue.splice(next, 1);
    if (task) {
      const pending = run(task).finally(() => running.delete(pending));
      running.add(pending);
    }
  }
  await Promise.all(running);

  if (completed.size !== tasks.length) {
    const detail = signal?.aborted ? "Cancelled." : failures.join("; ");
    throw new Error(
      `${completed.size} of ${tasks.length} deliveries completed. ${detail} Retry to send only the remaining copies.`
    );
  }
}
