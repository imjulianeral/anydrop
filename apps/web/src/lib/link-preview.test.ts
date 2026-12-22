import { describe, expect, it } from "vitest";

import { DEFAULT_LINK_DESIGN } from "./link-design.ts";
import {
  isLinkPreviewReady,
  LINK_PREVIEW_DESIGN,
  LINK_PREVIEW_READY,
  readLinkPreviewDesign,
} from "./link-preview.ts";

describe("link page preview messages", () => {
  it("a design message carries the design", () => {
    const design = {
      ...DEFAULT_LINK_DESIGN,
      title: "Hello",
      background: "image",
      background_image_url: "/media/background.png",
    };

    expect(
      readLinkPreviewDesign({ type: LINK_PREVIEW_DESIGN, design })
    ).toStrictEqual(design);
  });

  it.each([
    ["another type", { type: LINK_PREVIEW_READY, design: DEFAULT_LINK_DESIGN }],
    ["no design", { type: LINK_PREVIEW_DESIGN }],
    [
      "an unknown background",
      {
        type: LINK_PREVIEW_DESIGN,
        design: { ...DEFAULT_LINK_DESIGN, background: "plasma" },
      },
    ],
    [
      "a color that isn't hex",
      {
        type: LINK_PREVIEW_DESIGN,
        design: { ...DEFAULT_LINK_DESIGN, color: "red" },
      },
    ],
    [
      "a missing logo field",
      {
        type: LINK_PREVIEW_DESIGN,
        design: { ...DEFAULT_LINK_DESIGN, logo_url: undefined },
      },
    ],
  ])("ignores a message with %s", (_label, message) => {
    expect(readLinkPreviewDesign(message)).toBeNull();
  });

  it("recognizes the ready message", () => {
    expect(isLinkPreviewReady({ type: LINK_PREVIEW_READY })).toBeTruthy();
    expect(isLinkPreviewReady({ type: LINK_PREVIEW_DESIGN })).toBeFalsy();
    expect(isLinkPreviewReady(null)).toBeFalsy();
  });
});
