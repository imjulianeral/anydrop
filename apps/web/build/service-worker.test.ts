import { describe, expect, it } from "vitest";

import { precacheManifest } from "./service-worker.ts";

const files = [
  { fileName: "index.html", source: "<html>" },
  { fileName: "assets/index-a.js", source: "a" },
  { fileName: "assets/index-a.js.map", source: "{}" },
  { fileName: "sw.js", source: "worker" },
  { fileName: "_headers", source: "" },
];

describe("precache manifest", () => {
  it("lists the page, build files and shell files, but not maps or the worker", () => {
    expect(
      precacheManifest(files, ["/favicon.svg"]).urls.toSorted()
    ).toStrictEqual(["/", "/assets/index-a.js", "/favicon.svg"]);
  });

  it("changes version when any cached content changes", () => {
    const before = precacheManifest(files).version;
    const after = precacheManifest([
      { fileName: "index.html", source: "<html lang=en>" },
      ...files.slice(1),
    ]).version;
    expect(after).not.toBe(before);
    expect(precacheManifest(files).version).toBe(before);
  });
});
