import { describe, expect, it } from "vitest";

import { sharedText } from "#/lib/share-target.ts";

describe("shared text", () => {
  it("keeps the text and adds a URL it doesn't already contain", () => {
    expect(sharedText("Page", "Look at this", "https://a.example/x")).toBe(
      "Look at this\nhttps://a.example/x"
    );
  });

  it("doesn't repeat a URL the text already has", () => {
    expect(
      sharedText(null, "Look https://a.example/x", "https://a.example/x")
    ).toBe("Look https://a.example/x");
  });

  it("falls back to the title when there's no text", () => {
    expect(sharedText(" Title ", "", "https://a.example")).toBe(
      "Title\nhttps://a.example"
    );
    expect(sharedText(null, null, null)).toBe("");
  });
});
