import { describe, expect, it } from "vitest";

import { sendBatch } from "./send-batch.ts";

describe(sendBatch, () => {
  it("continues after a failed recipient and retries only undelivered copies", async () => {
    const attempts = [0, 0, 0];
    const tasks = attempts.map((_unused, index) => ({
      id: String(index),
      label: `Device ${index}`,
      send: () => {
        attempts[index] += 1;
        const secondDeviceIsOfflineOnce = index === 1 && attempts[index] === 1;
        return secondDeviceIsOfflineOnce
          ? Promise.reject(new Error("Offline"))
          : Promise.resolve();
      },
    }));
    const completed = new Set<string>();

    await expect(sendBatch(tasks, completed)).rejects.toThrow(
      "2 of 3 deliveries completed"
    );

    await sendBatch(tasks, completed);

    expect(attempts).toStrictEqual([1, 2, 1]);
    expect(completed.size).toBe(3);
  });

  it("stops queued deliveries when cancelled and can resume", async () => {
    const controller = new AbortController();
    let secondDeliveries = 0;
    const completed = new Set<string>();
    const tasks = [
      {
        id: "first",
        label: "First",
        send: () => {
          controller.abort();
          return Promise.resolve();
        },
      },
      {
        id: "second",
        label: "Second",
        send: () => {
          secondDeliveries += 1;
          return Promise.resolve();
        },
      },
    ];

    await expect(
      sendBatch(tasks, completed, controller.signal)
    ).rejects.toThrow("Cancelled");
    expect(secondDeliveries).toBe(0);

    await sendBatch(tasks, completed);

    expect(secondDeliveries).toBe(1);
  });

  it("runs up to the concurrency limit at once", async () => {
    let active = 0;
    let peak = 0;
    const tasks = Array.from({ length: 6 }, (_, index) => ({
      id: String(index),
      label: String(index),
      send: async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => {
          setTimeout(resolve, 5);
        });
        active -= 1;
      },
    }));
    const completed = new Set<string>();
    await sendBatch(tasks, completed, undefined, { concurrency: 3 });

    expect(peak).toBe(3);
    expect(completed.size).toBe(6);
  });

  it("stages one file at a time and keeps in-memory work within budget", async () => {
    const log: string[] = [];
    const task = (
      id: string,
      options: { bytes?: number; staged?: boolean }
    ) => ({
      id,
      label: id,
      ...options,
      send: async () => {
        log.push(`start ${id}`);
        await new Promise((resolve) => {
          setTimeout(resolve, 5);
        });
        log.push(`end ${id}`);
      },
    });
    await sendBatch(
      [
        task("staged-1", { staged: true }),
        task("staged-2", { staged: true }),
        task("small-1", { bytes: 60 }),
        task("small-2", { bytes: 60 }),
      ],
      new Set(),
      undefined,
      { concurrency: 4, memoryBytes: 100 }
    );

    expect(log.indexOf("start staged-2")).toBeGreaterThan(
      log.indexOf("end staged-1")
    );
    expect(log.indexOf("start small-2")).toBeGreaterThan(
      log.indexOf("end small-1")
    );

    const stagedAndInMemoryOverlap = log.indexOf("start small-1");

    expect(stagedAndInMemoryOverlap).toBeLessThan(log.indexOf("end staged-1"));
  });

  it("keeps deliveries sequential by default", async () => {
    const order: string[] = [];
    const tasks = ["first", "second"].map((id) => ({
      id,
      label: id,
      send: async () => {
        order.push(`start ${id}`);
        await Promise.resolve();
        order.push(`end ${id}`);
      },
    }));
    await sendBatch(tasks, new Set());

    expect(order).toStrictEqual([
      "start first",
      "end first",
      "start second",
      "end second",
    ]);
  });
});
