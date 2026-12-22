import { describe, expect, it } from "vitest";

import { summarizeFileProgress } from "./use-send-transfers.ts";

const file = (name: string, bytes: number) =>
  new File([new Uint8Array(bytes)], name);

describe(summarizeFileProgress, () => {
  it("rolls recipient copies into one entry per file, weighted by size", () => {
    const small = file("small", 100);
    const large = file("large", 300);
    const { files, overall } = summarizeFileProgress([
      { file: small, status: "sent", ratio: 1 },
      { file: small, status: "queued", ratio: 0 },
      { file: large, status: "sent", ratio: 1 },
      { file: large, status: "failed", ratio: 0.5, error: "Offline" },
    ]);

    expect(files.get(small)).toStrictEqual({
      status: "sending",
      ratio: 0.5,
      error: undefined,
    });
    expect(files.get(large)).toStrictEqual({
      status: "failed",
      ratio: 0.75,
      error: "Offline",
    });
    expect(overall).toBeCloseTo((0.5 * 200 + 0.75 * 600) / 800);
  });

  it("reports sent only when every copy arrived", () => {
    const only = file("only", 1);
    const { files } = summarizeFileProgress([
      { file: only, status: "sent", ratio: 1 },
      { file: only, status: "sent", ratio: 1 },
    ]);

    expect(files.get(only)?.status).toBe("sent");
    expect(summarizeFileProgress([]).overall).toBe(0);
  });
});
