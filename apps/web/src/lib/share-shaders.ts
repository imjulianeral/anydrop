export const SHARE_BACKGROUND_SHADER = "neuro-noise";

const BACKDROP_MAX_SCALE = 1.5;
const BACKDROP_MAX_PIXELS = 2560 * 1440;

export function backdropPixelBudget(
  width: number,
  height: number,
  pixelRatio: number
): number {
  const scale = Math.min(Math.max(pixelRatio, 1), BACKDROP_MAX_SCALE);
  return Math.min(BACKDROP_MAX_PIXELS, Math.round(width * height * scale ** 2));
}
