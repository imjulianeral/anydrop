import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

import { build } from "vite";
import type { Plugin } from "vite";

export const shellPublicFiles = [
  "/theme-init.js",
  "/favicon.svg",
  "/apple-touch-icon.png",
  "/manifest.webmanifest",
  "/brand/icon-192.png",
  "/brand/icon-512.png",
];

const PLACEHOLDER = "__PRECACHE__";

export const precacheManifest = (
  files: { fileName: string; source: string | Uint8Array }[],
  publicFiles = shellPublicFiles
): { version: string; urls: string[] } => {
  const built = files
    .filter(
      ({ fileName }) =>
        fileName !== "sw.js" &&
        !fileName.endsWith(".map") &&
        (fileName === "index.html" || fileName.startsWith("assets/"))
    )
    .toSorted((a, b) => a.fileName.localeCompare(b.fileName));
  const hash = createHash("sha256");
  for (const { fileName, source } of built) {
    hash.update(fileName).update(source);
  }
  for (const file of publicFiles) {
    hash.update(file);
  }
  const urls = built.map(({ fileName }) =>
    fileName === "index.html" ? "/" : `/${fileName}`
  );
  return {
    version: hash.digest("hex").slice(0, 16),
    urls: [...urls, ...publicFiles],
  };
};

export const serviceWorker = (): Plugin => ({
  name: "phemera:service-worker",
  apply: "build",
  generateBundle: {
    order: "post",
    async handler(_options, bundle) {
      if (!bundle["index.html"]) {
        this.error("index.html is not in the bundle yet");
      }
      const files = Object.values(bundle).map((output) => ({
        fileName: output.fileName,
        source: output.type === "chunk" ? output.code : output.source,
      }));
      const code = await buildWorker();
      if (!code.includes(PLACEHOLDER)) {
        this.error(`sw.js has no ${PLACEHOLDER} placeholder`);
      }
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: code.replaceAll(
          PLACEHOLDER,
          JSON.stringify(precacheManifest(files))
        ),
      });
    },
  },
});

const buildWorker = async (): Promise<string> => {
  const result = await build({
    configFile: false,
    logLevel: "warn",
    build: {
      write: false,
      emptyOutDir: false,
      lib: {
        entry: fileURLToPath(new URL("../sw/sw.ts", import.meta.url)),
        formats: ["iife"],
        name: "phemeraServiceWorker",
        fileName: () => "sw.js",
      },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  for (const output of outputs) {
    if ("output" in output) {
      const chunk = output.output.find((item) => item.type === "chunk");
      if (chunk?.type === "chunk") {
        return chunk.code;
      }
    }
  }
  throw new Error("The service worker build produced no code.");
};
