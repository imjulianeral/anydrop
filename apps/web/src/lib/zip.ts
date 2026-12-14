import { createSignalHasher } from "./content-signals.ts";
import type { FileHashes } from "./content-signals.ts";

export const maxBundleFiles = 1000;

export interface ZipEntry {
  name: string;
  size: number;
  crc32: number;
  modified: number;
}

const readChunkBytes = 4 * 1024 * 1024;
const zip64Limit = 0xff_ff_ff_ff;
const maxEntries16 = 0xff_ff;
const utf8Flag = 0x08_00;
const madeByUnix = 3 * 256;
const regularFileMode = 0o10_0644 * 0x1_00_00;
const localHeaderBytes = 30;
const centralHeaderBytes = 46;
const zip64EndBytes = 56;
const zip64LocatorBytes = 20;
const endBytes = 22;
const encoder = new TextEncoder();
const pathSeparators = /[\\/]/gu;
const extension = /(?<suffix>\.[^.]+)$/u;

class Writer {
  readonly bytes: Uint8Array<ArrayBuffer>;
  private readonly view: DataView;
  private offset = 0;

  constructor(size: number) {
    this.bytes = new Uint8Array(size);
    this.view = new DataView(this.bytes.buffer);
  }

  u16(value: number) {
    this.view.setUint16(this.offset, value, true);
    this.offset += 2;
  }

  u32(value: number) {
    this.view.setUint32(this.offset, value, true);
    this.offset += 4;
  }

  u64(value: number) {
    this.view.setBigUint64(this.offset, BigInt(value), true);
    this.offset += 8;
  }

  raw(bytes: Uint8Array) {
    this.bytes.set(bytes, this.offset);
    this.offset += bytes.length;
  }
}

const dosDateTime = (modified: number) => {
  const date = new Date(modified);
  if (Number.isNaN(date.getTime()) || date.getFullYear() < 1980) {
    return { time: 0, date: 33 };
  }
  return {
    time:
      date.getHours() * 2048 +
      date.getMinutes() * 32 +
      Math.floor(date.getSeconds() / 2),
    date:
      (Math.min(date.getFullYear(), 2107) - 1980) * 512 +
      (date.getMonth() + 1) * 32 +
      date.getDate(),
  };
};

interface EntryLayout {
  entry: ZipEntry;
  name: Uint8Array;
  offset: number;
  sizes64: boolean;
  offset64: boolean;
}

const writeCommon = (writer: Writer, layout: EntryLayout) => {
  const { entry, sizes64, offset64 } = layout;
  const { time, date } = dosDateTime(entry.modified);
  const size32 = sizes64 ? zip64Limit : entry.size;
  writer.u16(sizes64 || offset64 ? 45 : 20);
  writer.u16(utf8Flag);
  writer.u16(0);
  writer.u16(time);
  writer.u16(date);
  writer.u32(entry.crc32);
  writer.u32(size32);
  writer.u32(size32);
  writer.u16(layout.name.length);
};

const localHeader = (layout: EntryLayout) => {
  const extra = layout.sizes64 ? 20 : 0;
  const writer = new Writer(localHeaderBytes + layout.name.length + extra);
  writer.u32(0x04_03_4b_50);
  writeCommon(writer, layout);
  writer.u16(extra);
  writer.raw(layout.name);
  if (layout.sizes64) {
    writer.u16(0x00_01);
    writer.u16(16);
    writer.u64(layout.entry.size);
    writer.u64(layout.entry.size);
  }
  return writer.bytes;
};

const centralHeader = (layout: EntryLayout) => {
  const { entry, offset, sizes64, offset64 } = layout;
  const fields = [
    ...(sizes64 ? [entry.size, entry.size] : []),
    ...(offset64 ? [offset] : []),
  ];
  const extra = fields.length > 0 ? 4 + 8 * fields.length : 0;
  const writer = new Writer(centralHeaderBytes + layout.name.length + extra);
  writer.u32(0x02_01_4b_50);
  writer.u16(madeByUnix + (sizes64 || offset64 ? 45 : 20));
  writeCommon(writer, layout);
  writer.u16(extra);
  writer.u16(0);
  writer.u16(0);
  writer.u16(0);
  writer.u32(regularFileMode);
  writer.u32(offset64 ? zip64Limit : offset);
  writer.raw(layout.name);
  if (fields.length > 0) {
    writer.u16(0x00_01);
    writer.u16(8 * fields.length);
    for (const field of fields) {
      writer.u64(field);
    }
  }
  return writer.bytes;
};

const endRecords = (
  count: number,
  centralOffset: number,
  centralSize: number,
  forceZip64: boolean
) => {
  const zip64 =
    forceZip64 ||
    count >= maxEntries16 ||
    centralOffset >= zip64Limit ||
    centralSize >= zip64Limit;
  const writer = new Writer(
    (zip64 ? zip64EndBytes + zip64LocatorBytes : 0) + endBytes
  );
  if (zip64) {
    writer.u32(0x06_06_4b_50);
    writer.u64(zip64EndBytes - 12);
    writer.u16(madeByUnix + 45);
    writer.u16(45);
    writer.u32(0);
    writer.u32(0);
    writer.u64(count);
    writer.u64(count);
    writer.u64(centralSize);
    writer.u64(centralOffset);
    writer.u32(0x07_06_4b_50);
    writer.u32(0);
    writer.u64(centralOffset + centralSize);
    writer.u32(1);
  }
  writer.u32(0x06_05_4b_50);
  writer.u16(0);
  writer.u16(0);
  writer.u16(zip64 ? maxEntries16 : count);
  writer.u16(zip64 ? maxEntries16 : count);
  writer.u32(zip64 ? zip64Limit : centralSize);
  writer.u32(zip64 ? zip64Limit : centralOffset);
  writer.u16(0);
  return writer.bytes;
};

export const buildZip = (
  entries: { entry: ZipEntry; data: Blob }[],
  { forceZip64 = false }: { forceZip64?: boolean } = {}
): Blob => {
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { entry, data } of entries) {
    if (data.size !== entry.size) {
      throw new Error(`${entry.name} changed while it was being packed.`);
    }
    const layout = {
      entry,
      name: encoder.encode(entry.name),
      offset,
      sizes64: forceZip64 || entry.size >= zip64Limit,
      offset64: forceZip64 || offset >= zip64Limit,
    };
    const local = localHeader(layout);
    parts.push(local, data);
    central.push(centralHeader(layout));
    offset += local.length + entry.size;
  }
  const centralSize = central.reduce((sum, bytes) => sum + bytes.length, 0);
  return new Blob(
    [
      ...parts,
      ...central,
      endRecords(entries.length, offset, centralSize, forceZip64),
    ],
    { type: "application/zip" }
  );
};

export const uniqueNames = (names: string[]): string[] => {
  const taken = new Set<string>();
  return names.map((original) => {
    const base = original.replaceAll(pathSeparators, "_") || "file";
    const suffix = extension.exec(base)?.groups?.suffix ?? "";
    const stem = base.slice(0, base.length - suffix.length);
    let name = base;
    for (let copy = 2; taken.has(name.toLowerCase()); copy += 1) {
      name = `${stem} (${copy})${suffix}`;
    }
    taken.add(name.toLowerCase());
    return name;
  });
};

export const bundleName = (count: number): string => `${count} files.zip`;

export const bundleFiles = async (
  files: File[],
  {
    signal,
    onProgress,
  }: { signal?: AbortSignal; onProgress?: (ratio: number) => void } = {}
): Promise<{ file: File; members: FileHashes[] }> => {
  if (files.length > maxBundleFiles) {
    throw new Error(`A link can hold up to ${maxBundleFiles} files.`);
  }
  const names = uniqueNames(files.map((file) => file.name));
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const { createCRC32 } = await import("#/lib/wasm/digests.ts");
  const crc = await createCRC32();
  const entries: { entry: ZipEntry; data: Blob }[] = [];
  const members: FileHashes[] = [];
  let read = 0;
  for (const [index, file] of files.entries()) {
    crc.init();
    // oxlint-disable-next-line no-await-in-loop -- Files are read one at a time.
    const hasher = await createSignalHasher();
    for (let offset = 0; offset < file.size; offset += readChunkBytes) {
      signal?.throwIfAborted();
      // oxlint-disable-next-line no-await-in-loop
      const chunk = await file
        .slice(offset, offset + readChunkBytes)
        .arrayBuffer();
      const bytes = new Uint8Array(chunk);
      crc.update(bytes);
      hasher.update(bytes);
      read += bytes.length;
      onProgress?.(total === 0 ? 1 : read / total);
    }
    members.push(hasher.digest());
    entries.push({
      entry: {
        name: names[index] ?? "file",
        size: file.size,
        crc32: Number.parseInt(crc.digest("hex"), 16),
        modified: file.lastModified,
      },
      data: file,
    });
  }
  signal?.throwIfAborted();
  onProgress?.(1);
  return {
    file: new File([buildZip(entries)], bundleName(files.length), {
      type: "application/zip",
    }),
    members,
  };
};
