import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import "./api.ts";

describe("download URLs", () => {
  let resolveAssetUrl: (url: string) => string = String;

  beforeAll(async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test");
    vi.resetModules();
    ({ resolveAssetUrl } = await import("./api.ts"));
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("keeps decrypted file downloads in the browser when the API uses another origin", () => {
    const url = "blob:https://app.example.test/decrypted-file";

    expect(resolveAssetUrl(url)).toBe(url);
  });

  it("resolves backend paths without changing absolute download URLs", () => {
    expect(resolveAssetUrl("/api/v1/files/file-1")).toBe(
      "https://api.example.test/api/v1/files/file-1"
    );

    const url = "https://storage.example.test/file-1";

    expect(resolveAssetUrl(url)).toBe(url);
  });
});
