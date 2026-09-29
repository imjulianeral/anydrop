interface RadialAnchor {
  x: number;
  y: number;
  radius: number;
  viewportWidth: number;
  viewportHeight: number;
}

interface Slot {
  x: number;
  y: number;
}

/** Where an action sits: above the device, or fanned below it. */
export type SlotPosition = "top" | "below";

// Room between the device and its actions for the device's name.
const NAME_CLEARANCE = 56;
// Least space between neighbouring actions, so their labels stay apart too.
const ACTION_GAP = 16;

const fits = (anchor: RadialAnchor, itemSize: number, { x, y }: Slot) =>
  anchor.x + x >= itemSize / 2 + 24 &&
  anchor.x + x <= anchor.viewportWidth - itemSize / 2 - 24 &&
  anchor.y + y >= itemSize / 2 + 12 &&
  anchor.y + y <= anchor.viewportHeight - itemSize / 2 - 44;

const at = (angle: number, distance: number): Slot => ({
  x: Math.cos(angle) * distance,
  y: Math.sin(angle) * distance,
});

/**
 * Offsets from the device's center for each action, in `positions` order.
 * Top actions sit above the device and the rest fan out below it. Near the
 * viewport edge that layout would clip, so every action moves onto one arc
 * facing the middle of the screen instead, top actions highest. Either way
 * neighbours stay at least `itemSize + ACTION_GAP` apart.
 */
export function actionSlots(
  anchor: RadialAnchor,
  positions: readonly SlotPosition[],
  itemSize: number
): Slot[] {
  const count = positions.length;
  const distance = anchor.radius + itemSize / 2 + NAME_CLEARANCE;

  const belowCount = positions.filter(
    (position) => position === "below"
  ).length;
  const topCount = count - belowCount;
  const belowSpread = Math.min(
    (2 * Math.PI) / 3,
    (Math.PI / 4) * Math.max(1, belowCount - 1)
  );
  const topSpread = (Math.PI / 4) * Math.max(0, topCount - 1);
  let topIndex = 0;
  let belowIndex = 0;
  const preferred = positions.map((position) => {
    if (position === "top") {
      const angle =
        -Math.PI / 2 -
        topSpread / 2 +
        (topCount === 1 ? 0 : (topSpread / (topCount - 1)) * topIndex);
      topIndex += 1;
      return at(angle, distance);
    }
    const angle =
      Math.PI / 2 -
      belowSpread / 2 +
      (belowCount === 1 ? 0 : (belowSpread / (belowCount - 1)) * belowIndex);
    belowIndex += 1;
    return at(angle, distance);
  });
  if (preferred.every((slot) => fits(anchor, itemSize, slot))) {
    return preferred;
  }

  // The chord between neighbours on the arc is at least itemSize + gap.
  const minStep =
    2 * Math.asin(Math.min(1, (itemSize + ACTION_GAP) / (2 * distance)));
  const step = Math.max(minStep, (2 * Math.PI) / 3 / Math.max(1, count - 1));
  const towardCenter = Math.atan2(
    anchor.viewportHeight / 2 - anchor.y,
    anchor.viewportWidth / 2 - anchor.x
  );
  const start = towardCenter - (step * (count - 1)) / 2;
  const arc = Array.from({ length: count }, (_, index) =>
    at(start + index * step, distance)
  ).toSorted((a, b) => a.y - b.y);

  // Highest arc slots go to top actions, the rest keep their order below.
  let nextTop = 0;
  let nextBelow = topCount;
  return positions.map((position) => {
    if (position === "top") {
      nextTop += 1;
      return arc[nextTop - 1];
    }
    nextBelow += 1;
    return arc[nextBelow - 1];
  });
}
