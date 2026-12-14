import { beforeEach, describe, expect, it } from "vitest";

import { migrateLegacyStorage } from "./legacy-storage.ts";

const contents = (storage: Storage) =>
  Object.fromEntries(
    Array.from({ length: storage.length }, (_unused, index) => {
      const key = storage.key(index) ?? "";
      return [key, storage.getItem(key)];
    })
  );

describe("legacy storage", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("moves pre-rename keys to their Phemera names", () => {
    localStorage.setItem("anyshare.device", '{"id":"d1"}');
    localStorage.setItem("anyshare.device-ecdh", "keys");
    localStorage.setItem("anyshare.link-keys", "{}");
    localStorage.setItem("anyshare.theme", "dark");
    sessionStorage.setItem("anyshare:account-view", "sign-up");

    migrateLegacyStorage();

    expect(contents(localStorage)).toStrictEqual({
      "phemera.device": '{"id":"d1"}',
      "phemera.device-ecdh": "keys",
      "phemera.link-keys": "{}",
      "phemera.theme": "dark",
    });
    expect(contents(sessionStorage)).toStrictEqual({
      "phemera:account-view": "sign-up",
    });
  });

  it("never overwrites a value already stored under the new name", () => {
    localStorage.setItem("anyshare.device", "old");
    localStorage.setItem("phemera.device", "new");

    migrateLegacyStorage();

    expect(localStorage.getItem("phemera.device")).toBe("new");
    expect(localStorage.getItem("anyshare.device")).toBeNull();
  });
});
