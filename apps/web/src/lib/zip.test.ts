import { crc32 } from "hash-wasm";
import { describe, expect, it } from "vitest";

import "#/lib/wasm/digests.ts";

import { hashFile } from "./content-signals.ts";
import { buildZip, bundleFiles, maxBundleFiles, uniqueNames } from "./zip.ts";

const decoder = new TextDecoder();

const readZipThroughCentralDirectory = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const end = bytes.length - 22;

  expect(view.getUint32(end, true)).toBe(0x06_05_4b_50);

  let count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (offset === 0xff_ff_ff_ff) {
    const locator = end - 20;

    expect(view.getUint32(locator, true)).toBe(0x07_06_4b_50);

    const record = Number(view.getBigUint64(locator + 8, true));

    expect(view.getUint32(record, true)).toBe(0x06_06_4b_50);

    count = Number(view.getBigUint64(record + 32, true));
    offset = Number(view.getBigUint64(record + 48, true));
  }
  const files: { name: string; body: string; crc: number }[] = [];
  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(offset, true)).toBe(0x02_01_4b_50);

    const crc = view.getUint32(offset + 16, true);
    let size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    let local = view.getUint32(offset + 42, true);
    const name = decoder.decode(
      bytes.subarray(offset + 46, offset + 46 + nameLength)
    );
    const extra = offset + 46 + nameLength;
    let field = extra + 4;
    if (size === 0xff_ff_ff_ff) {
      size = Number(view.getBigUint64(field, true));
      field += 16;
    }
    if (local === 0xff_ff_ff_ff) {
      local = Number(view.getBigUint64(field, true));
    }

    expect(view.getUint32(local, true)).toBe(0x04_03_4b_50);

    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    files.push({
      name,
      crc,
      body: decoder.decode(bytes.subarray(start, start + size)),
    });
    offset = extra + extraLength;
  }
  return files;
};

const text = (name: string, body: string) =>
  new File([body], name, { lastModified: Date.UTC(2026, 8, 29, 12) });

describe(bundleFiles, () => {
  it("packs files into one readable zip with per-file hashes", async () => {
    const files = [
      text("a.txt", "hello"),
      text("a.txt", ""),
      text("b", "wörld"),
    ];
    const ratios: number[] = [];
    const { file, members } = await bundleFiles(files, {
      onProgress: (ratio) => ratios.push(ratio),
    });

    expect(file.name).toBe("3 files.zip");
    expect(file.type).toBe("application/zip");
    expect(members).toStrictEqual(
      await Promise.all(files.map((item) => hashFile(item)))
    );
    expect(ratios.at(-1)).toBe(1);
  });

  it("stores each file under a unique name with its CRC-32", async () => {
    const files = [
      text("a.txt", "hello"),
      text("a.txt", ""),
      text("b", "wörld"),
    ];
    const { file } = await bundleFiles(files);
    const entries = await readZipThroughCentralDirectory(file);

    expect(entries.map(({ name, body }) => ({ name, body }))).toStrictEqual([
      { name: "a.txt", body: "hello" },
      { name: "a (2).txt", body: "" },
      { name: "b", body: "wörld" },
    ]);
    expect(entries[0]?.crc).toBe(Number.parseInt(await crc32("hello"), 16));
  });

  it("refuses more files than a bundle can hold", async () => {
    const files = Array.from({ length: maxBundleFiles + 1 }, () =>
      text("a", "")
    );

    await expect(bundleFiles(files)).rejects.toThrow("up to 1000 files");
  });

  it("stops when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      bundleFiles([text("a", "x")], { signal: controller.signal })
    ).rejects.toThrow("aborted");
  });
});

describe(buildZip, () => {
  it("writes ZIP64 records that point at the same entries", async () => {
    const entries = await Promise.all(
      ["one", "two"].map(async (body, index) => ({
        entry: {
          name: `${index}.txt`,
          size: body.length,
          crc32: Number.parseInt(await crc32(body), 16),
          modified: 0,
        },
        data: new Blob([body]),
      }))
    );
    const files = await readZipThroughCentralDirectory(
      buildZip(entries, { forceZip64: true })
    );

    expect(files.map(({ name, body }) => [name, body])).toStrictEqual([
      ["0.txt", "one"],
      ["1.txt", "two"],
    ]);
  });
});

describe(uniqueNames, () => {
  it("renames case-insensitive duplicates and strips path separators", () => {
    expect(
      uniqueNames(["Photo.JPG", "photo.jpg", "photo.jpg", "a/b", "", ".env"])
    ).toStrictEqual([
      "Photo.JPG",
      "photo (2).jpg",
      "photo (3).jpg",
      "a_b",
      "file",
      ".env",
    ]);
  });
});
