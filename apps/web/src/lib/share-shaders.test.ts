import { describe, expect, it } from "vitest";

import { backdropPixelBudget } from "./share-shaders.ts";

describe("backdrop pixel budget", () => {
  it("renders every pixel of an ordinary desktop screen", () => {
    expect(backdropPixelBudget(1920, 1080, 1)).toBe(1920 * 1080);
    expect(backdropPixelBudget(2560, 1440, 1)).toBe(2560 * 1440);
  });

  it("stops at 1.5 canvas pixels per CSS pixel on dense screens", () => {
    expect(backdropPixelBudget(390, 844, 3)).toBe(390 * 844 * 1.5 ** 2);
    expect(backdropPixelBudget(1512, 982, 2)).toBe(1512 * 982 * 1.5 ** 2);
  });

  it("caps very large screens and never drops below one pixel per CSS pixel", () => {
    expect(backdropPixelBudget(3840, 2160, 1)).toBe(2560 * 1440);
    expect(backdropPixelBudget(1280, 720, 0.8)).toBe(1280 * 720);
  });
});
