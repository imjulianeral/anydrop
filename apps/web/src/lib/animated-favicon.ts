const INK = "#0a0a0a";
const PAPER = "#fafafa";
const BLUE = "#47a6ff";
const LOOP_MS = 3600;
const FRAME_MS = 100;

type Beat = readonly [
  fadeOutStart: number,
  fadeOutEnd: number,
  returnStart: number,
  returnEnd: number,
];

interface Echo {
  path: string;
  opacity: number;
  beat: Beat;
}

const ECHOES: readonly Echo[] = [
  { path: "M16 40h44v44h-44Z", opacity: 0.22, beat: [0.4, 0.5, 0.82, 0.9] },
  { path: "M23 33h44v44h-44Z", opacity: 0.45, beat: [0.48, 0.58, 0.76, 0.84] },
  { path: "M31 25h44v44h-44Z", opacity: 1, beat: [0.56, 0.66, 0.7, 0.78] },
];
const BLOCK = "M40 16h44v44h-44Z";

const smooth = (t: number) => t * t * (3 - 2 * t);

export const echoVisibility = (beat: Beat, t: number): number => {
  const [fadeOutStart, fadeOutEnd, returnStart, returnEnd] = beat;
  if (t <= fadeOutStart || t >= returnEnd) {
    return 1;
  }
  if (t < fadeOutEnd) {
    return 1 - smooth((t - fadeOutStart) / (fadeOutEnd - fadeOutStart));
  }
  if (t <= returnStart) {
    return 0;
  }
  return smooth((t - returnStart) / (returnEnd - returnStart));
};

export const faviconFrame = (t: number): string => {
  const echoes = ECHOES.map((echo) => {
    const opacity = (echo.opacity * echoVisibility(echo.beat, t)).toFixed(3);
    return `<path fill="${BLUE}" fill-opacity="${opacity}" d="${echo.path}"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="14 14 72 72"><style>.i{fill:${INK}}@media (prefers-color-scheme:dark){.i{fill:${PAPER}}}</style>${echoes}<path class="i" d="${BLOCK}"/></svg>`;
};

export const startAnimatedFavicon = (): void => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  const link = document.querySelector<HTMLLinkElement>(
    'link[rel="icon"][type="image/svg+xml"]'
  );
  if (!link) {
    return;
  }
  const original = link.href;
  const frames = Array.from(
    { length: LOOP_MS / FRAME_MS },
    (_, index) =>
      `data:image/svg+xml,${encodeURIComponent(faviconFrame((index * FRAME_MS) / LOOP_MS))}`
  );
  const start = performance.now();
  let shown = -1;
  window.setInterval(() => {
    const index = Math.floor(
      ((performance.now() - start) % LOOP_MS) / FRAME_MS
    );
    if (index === shown) {
      return;
    }
    shown = index;
    link.href = frames[index] ?? original;
  }, FRAME_MS);
};
