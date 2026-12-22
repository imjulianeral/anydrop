import { http, HttpResponse } from "msw";
import type { HttpResponseResolver } from "msw";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { maxFileBytes } from "./config.ts";
import { interceptNetwork } from "./network.test-utils.ts";
import { multipartRanges } from "./upload.ts";
import type { uploadFile as UploadFile } from "./upload.ts";

const partSize = 5 * 1024 * 1024;
const fileSize = partSize * 4 + 1;
const multipart = {
  type: "multipart",
  part_size: partSize,
  part_count: 5,
} as const;
const completed = { transfer: { id: "transfer", status: "uploaded" } };
const signals = { md5: "0".repeat(32), sha256: "0".repeat(64) };
const apiOrigin = "https://api.phemera.test";
const validEtag = `"${"a".repeat(32)}"`;
const r2Cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "PUT",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers": "ETag",
};

interface PartPlan {
  delay?: number;
  networkError?: boolean;
  etag?: string | null;
  status?: number;
}

interface Completion {
  parts?: { part_number: number }[];
  password?: string;
  signals?: unknown;
}

const largeFile = () => new File([new Uint8Array(fileSize)], "large.bin");

const network = interceptNetwork();

const r2 = {
  active: 0,
  peakActive: 0,
  received: [] as number[],
  receivedBytes: new Map<number, number>(),
  aborted: [] as number[],
};
const backend = {
  signed: [] as number[],
  completions: [] as Completion[],
  cleanups: 0,
  cleanedUpWhilePartsInFlight: false,
};
let planPart: (partNumber: number) => PartPlan;
const r2Events = new EventTarget();

const settle = (plan: PartPlan, signal: AbortSignal) =>
  new Promise<"aborted" | "finished">((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abort = () => {
      clearTimeout(timer);
      resolve("aborted");
    };
    signal.addEventListener("abort", abort, { once: true });
    if (plan.delay !== undefined) {
      timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve("finished");
      }, plan.delay);
    }
  });

const receivePart: HttpResponseResolver<{ part: string }> = async ({
  params,
  request,
}) => {
  const partNumber = Number(params.part);
  const plan = planPart(partNumber);
  const body = await request.arrayBuffer();
  r2.receivedBytes.set(partNumber, body.byteLength);
  r2.active += 1;
  r2.peakActive = Math.max(r2.peakActive, r2.active);
  if (r2.active === 3) {
    r2Events.dispatchEvent(new Event("parts-in-flight"));
  }
  r2.received.push(partNumber);
  const outcome = await settle(plan, request.signal);
  r2.active -= 1;
  if (outcome === "aborted") {
    r2.aborted.push(partNumber);
    return HttpResponse.error();
  }
  if (plan.networkError) {
    return HttpResponse.error();
  }
  return new HttpResponse(null, {
    status: plan.status ?? 200,
    headers:
      plan.etag === null ? r2Cors : { ...r2Cors, ETag: plan.etag ?? validEtag },
  });
};

const transferApi = (target: object = multipart) => [
  http.post(`${apiOrigin}/api/v1/transfers/transfer/multipart`, () =>
    HttpResponse.json(target)
  ),
  http.post(
    `${apiOrigin}/api/v1/transfers/transfer/multipart/parts`,
    async ({ request }) => {
      const { part_number: partNumber } = (await request.json()) as {
        part_number: number;
      };
      backend.signed.push(partNumber);
      return HttpResponse.json({
        url: `https://r2.test/parts/${partNumber}`,
        headers: {},
      });
    }
  ),
  http.delete(`${apiOrigin}/api/v1/transfers/transfer/multipart`, () => {
    backend.cleanups += 1;
    backend.cleanedUpWhilePartsInFlight ||= r2.active !== 0;
    return new HttpResponse(null, { status: 204 });
  }),
  http.post(
    `${apiOrigin}/api/v1/transfers/transfer/complete`,
    async ({ request }) => {
      const body = await request.text();
      backend.completions.push(
        body === "" ? {} : (JSON.parse(body) as Completion)
      );
      return HttpResponse.json(completed);
    }
  ),
  http.options(
    "https://r2.test/*",
    () => new HttpResponse(null, { status: 204, headers: r2Cors })
  ),
  http.put("https://r2.test/parts/:part", receivePart),
  http.put("https://r2.test/single/:part", receivePart),
];

describe("file uploads", () => {
  let uploadFile: typeof UploadFile;

  beforeAll(async () => {
    vi.stubEnv("VITE_API_URL", apiOrigin);
    vi.resetModules();
    ({ uploadFile } = await import("./upload.ts"));
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    Object.assign(r2, {
      active: 0,
      peakActive: 0,
      received: [],
      receivedBytes: new Map(),
      aborted: [],
    });
    Object.assign(backend, {
      signed: [],
      completions: [],
      cleanups: 0,
      cleanedUpWhilePartsInFlight: false,
    });
    planPart = (partNumber) => ({ delay: (6 - partNumber) * 10 });
    network.use(...transferApi());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("slices the file, limits concurrency, and completes with the password", async () => {
    const progress: number[] = [];
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      (ratio) => progress.push(ratio),
      undefined,
      "four random words",
      signals
    );
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toStrictEqual(completed);
    expect([...r2.receivedBytes.values()]).toStrictEqual([
      partSize,
      partSize,
      partSize,
      partSize,
      1,
    ]);
    expect(progress.at(-1)).toBe(1);

    const [completion] = backend.completions;

    expect({
      peakActive: r2.peakActive,
      receivedParts: r2.received,
      password: completion?.password,
      signals: completion?.signals,
      completedParts: completion?.parts?.map((part) => part.part_number),
      progressBeforeEnd: progress
        .slice(0, -1)
        .every((ratio) => ratio >= 0 && ratio < 1),
      cleanups: backend.cleanups,
    }).toStrictEqual({
      peakActive: 3,
      receivedParts: [1, 2, 3, 4, 5],
      password: "four random words",
      signals,
      completedParts: [1, 2, 3, 4, 5],
      progressBeforeEnd: true,
      cleanups: 0,
    });
  });

  it("plans a maximum-size R2 file within R2's part limits", () => {
    const size = 5 * 1024 ** 4 - 5 * 1024 ** 3;

    expect(maxFileBytes).toBe(size);

    const largePartSize = 524 * 1024 ** 2;
    const ranges = multipartRanges(size, largePartSize, 9996);

    expect(ranges).toHaveLength(9996);
    expect(ranges.at(-1)).toStrictEqual([9995 * largePartSize, size]);
    expect(() => multipartRanges(size, partSize, 10_001)).toThrow(
      "Invalid multipart upload configuration"
    );
    expect(() => multipartRanges(fileSize, partSize, 4)).toThrow(
      "Invalid multipart upload configuration"
    );
  });

  it("retries only the failed part with a fresh signed URL", async () => {
    let failed = false;
    planPart = (partNumber) => {
      const status = partNumber === 2 && !failed ? 403 : 200;
      if (status === 403) {
        failed = true;
      }
      return { delay: 10, status };
    };
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      () => null
    );
    await vi.runAllTimersAsync();
    await promise;

    expect(backend.signed.filter((number) => number === 2)).toHaveLength(2);
    expect(r2.received.filter((number) => number !== 2)).toStrictEqual([
      1, 3, 4, 5,
    ]);
  });

  it("stops other parts and aborts R2 after a permanent failure", async () => {
    planPart = (partNumber) =>
      partNumber === 1 ? { delay: 10, status: 400 } : {};
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      () => null
    );
    void promise.catch(() => null);
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow("Upload failed (400)");
    expect(r2.received).toHaveLength(3);
    expect({
      aborted: new Set(r2.aborted),
      abortedCount: r2.aborted.length,
      cleanups: backend.cleanups,
      cleanedUpWhilePartsInFlight: backend.cleanedUpWhilePartsInFlight,
      completions: backend.completions.length,
    }).toStrictEqual({
      aborted: new Set([2, 3]),
      abortedCount: 2,
      cleanups: 1,
      cleanedUpWhilePartsInFlight: false,
      completions: 0,
    });
  });

  it("bounds retries for network failures and cleans up incomplete uploads", async () => {
    planPart = () => ({ delay: 10, networkError: true });
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      () => null
    );
    void promise.catch(() => null);
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow(TypeError);
    expect(backend.signed.filter((number) => number === 1)).toHaveLength(3);
    expect(backend.cleanups).toBe(1);
  });

  it("rejects missing ETags instead of completing an invalid upload", async () => {
    planPart = () => ({ delay: 10, etag: null });
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      () => null
    );
    void promise.catch(() => null);
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow("ETag");
    expect(backend.completions).toHaveLength(0);
  });

  it("supports cancellation while parts are in flight", async () => {
    planPart = () => ({});
    const controller = new AbortController();
    const partsInFlight = new Promise((resolve) => {
      r2Events.addEventListener("parts-in-flight", resolve, { once: true });
    });
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      () => null,
      controller.signal
    );
    void promise.catch(() => null);
    await partsInFlight;
    controller.abort(new Error("cancelled"));
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow("cancelled");
    expect(r2.active).toBe(0);
    expect(r2.aborted).toHaveLength(3);
  });

  it("retains single PUT uploads for small files and local development", async () => {
    planPart = () => ({ delay: 10, etag: null });
    const promise = uploadFile(
      "token",
      "transfer",
      {
        type: "single",
        url: "https://r2.test/single/1",
        headers: { "Content-Type": "text/plain" },
      },
      new File(["hello"], "hello.txt"),
      () => null
    );
    await vi.runAllTimersAsync();

    await expect(promise).resolves.toStrictEqual(completed);
    expect(r2.received).toHaveLength(1);
    expect(backend.completions).toHaveLength(1);
  });

  it("does not abort an upload after an uncertain completion response", async () => {
    let completionAttempts = 0;
    network.use(
      http.post(`${apiOrigin}/api/v1/transfers/transfer/complete`, () => {
        completionAttempts += 1;
        return HttpResponse.json(
          { error: "storage unavailable" },
          { status: 503 }
        );
      })
    );
    const progress: number[] = [];
    const promise = uploadFile(
      "token",
      "transfer",
      multipart,
      largeFile(),
      (ratio) => progress.push(ratio)
    );
    void promise.catch(() => null);
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow("storage unavailable");
    expect(completionAttempts).toBe(3);
    expect(backend.cleanups).toBe(0);
    expect(progress).not.toContain(1);
  });
});
