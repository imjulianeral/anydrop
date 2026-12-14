import { describe, expect, it } from "vitest";

import { migrateLegacyStorage } from "./legacy-storage.ts";

describe("legacy storage without Web Storage", () => {
  it("keeps starting when the runtime has no usable storage", () => {
    expect(globalThis.localStorage).toBeUndefined();
    expect(() => migrateLegacyStorage()).not.toThrow();
  });
});
