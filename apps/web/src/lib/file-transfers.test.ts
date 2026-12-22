import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  beginFileTransfer,
  getFileTransfers,
  noteBrowserDownload,
} from "./file-transfers.ts";

describe("file transfer progress", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses measured progress and keeps completion visible briefly", () => {
    const transfer = beginFileTransfer({
      direction: "upload",
      name: "photo.png",
      totalBytes: 100,
    });

    transfer.update("Uploading", 0.35);

    expect(getFileTransfers().at(-1)).toMatchObject({
      name: "photo.png",
      phase: "Uploading",
      progress: 0.35,
      status: "running",
    });

    transfer.done();

    expect(getFileTransfers().at(-1)).toMatchObject({
      progress: 1,
      status: "done",
    });

    vi.advanceTimersByTime(2000);

    expect(getFileTransfers()).toHaveLength(1);

    vi.advanceTimersByTime(500);

    expect(getFileTransfers()).toHaveLength(0);
  });

  it("shows a browser download handoff without inventing completion", () => {
    noteBrowserDownload("report.pdf");

    expect(getFileTransfers().at(-1)).toMatchObject({
      direction: "download",
      name: "report.pdf",
      progress: null,
      status: "handoff",
    });

    vi.advanceTimersByTime(1500);

    expect(getFileTransfers()).toHaveLength(1);

    vi.advanceTimersByTime(300);

    expect(getFileTransfers()).toHaveLength(0);
  });
});
