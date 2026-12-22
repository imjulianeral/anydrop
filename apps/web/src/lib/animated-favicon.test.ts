import { describe, expect, it } from "vitest";

import { echoVisibility, faviconFrame } from "./animated-favicon.ts";

describe("animated favicon", () => {
  const beat = [0.4, 0.5, 0.8, 0.9] as const;

  it("fades a copy out, holds it hidden, then brings it back", () => {
    expect(echoVisibility(beat, 0)).toBe(1);
    expect(echoVisibility(beat, 0.45)).toBeCloseTo(0.5);
    expect(echoVisibility(beat, 0.6)).toBe(0);
    expect(echoVisibility(beat, 0.85)).toBeCloseTo(0.5);
    expect(echoVisibility(beat, 0.95)).toBe(1);
  });

  it("starts the loop on the full logo", () => {
    const frame = faviconFrame(0);

    expect(frame).toContain('fill-opacity="0.220"');
    expect(frame).toContain('fill-opacity="0.450"');
    expect(frame).toContain('fill-opacity="1.000"');
  });
});
