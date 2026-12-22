import { describe, expect, it } from "vitest";

import { actionSlots } from "./radial-slots.ts";
import type { SlotPosition } from "./radial-slots.ts";

const ITEM = 64;
const desktop = {
  x: 640,
  y: 400,
  radius: 88,
  viewportWidth: 1280,
  viewportHeight: 800,
};
const mobile = (x: number, radius: number) => ({
  x,
  y: 422,
  radius,
  viewportWidth: 390,
  viewportHeight: 844,
});

const expectApart = (slots: { x: number; y: number }[]) => {
  for (const [index, slot] of slots.entries()) {
    for (const other of slots.slice(index + 1)) {
      expect(Math.hypot(slot.x - other.x, slot.y - other.y)).toBeGreaterThan(
        ITEM
      );
    }
  }
};

describe("radial action slots", () => {
  it("fans actions below the device without overlapping it or one another", () => {
    const slots = actionSlots(desktop, ["below", "below", "below"], ITEM);

    expect(slots).toHaveLength(3);

    for (const slot of slots) {
      expect(slot.y).toBeGreaterThan(50);
      expect(Math.hypot(slot.x, slot.y)).toBeGreaterThan(88 + 32);
    }
    expectApart(slots);

    expect(slots.some(({ x }) => x < -50)).toBeTruthy();
    expect(slots.some(({ x }) => x > 50)).toBeTruthy();
  });

  it("places the top action above the device and the rest below its name", () => {
    const [top, ...below] = actionSlots(
      desktop,
      ["top", "below", "below"],
      ITEM
    );

    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeLessThan(-(88 + 32));

    for (const slot of below) {
      expect(slot.y - ITEM / 2).toBeGreaterThan(88 + 36);
    }

    expect(below.some(({ x }) => x < 0)).toBeTruthy();
    expect(below.some(({ x }) => x > 0)).toBeTruthy();
  });

  const layouts: SlotPosition[][] = [
    ["below", "below"],
    ["below", "below", "below"],
    ["top", "below", "below"],
  ];

  it.each(
    [0, 20, 60, 120, 195, 270, 330, 370, 390].flatMap((x) =>
      [57, 88].flatMap((radius) =>
        layouts.map((positions) => ({ x, radius, positions }))
      )
    )
  )(
    "keeps actions apart and on screen on mobile at x=$x, radius=$radius, $positions",
    ({ x, radius, positions }) => {
      const anchor = mobile(x, radius);
      const slots = actionSlots(anchor, positions, ITEM);
      expectApart(slots);
      for (const slot of slots) {
        expect(Math.hypot(slot.x, slot.y)).toBeGreaterThan(radius + ITEM / 2);
        expect(anchor.x + slot.x - ITEM / 2).toBeGreaterThanOrEqual(0);
        expect(anchor.x + slot.x + ITEM / 2).toBeLessThanOrEqual(390);
        expect(anchor.y + slot.y - 44).toBeGreaterThanOrEqual(0);
        expect(anchor.y + slot.y + 76).toBeLessThanOrEqual(844);
      }
    }
  );

  it("keeps the top action highest when a device sits at the edge", () => {
    const [top, ...below] = actionSlots(
      mobile(20, 88),
      ["top", "below", "below"],
      ITEM
    );
    for (const slot of below) {
      expect(top.y).toBeLessThan(slot.y);
    }
  });
});
