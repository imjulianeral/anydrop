// Afterimage × crescent-p remix. The mark is the user's p (path data kept verbatim) with blue afterimages;
// the wordmark is lettering derived from that p: crescent bowls that taper to a point, round-capped monoline strokes.
// Run from this folder: `nub remix.mjs` → writes remix/*.svg
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = "remix";
mkdirSync(OUT, { recursive: true });

const INK = "#0a0a0a";
const PAPER = "#fafafa";
const BLUE = "#47a6ff";
const n = (v) => Number(v.toFixed(2));

// ---------- the p, verbatim from the approved drawing (64-unit space) ----------
const P_BOWL =
  "M16.75 24.25 L16.76 23.61 L16.80 22.97 L16.87 22.33 L16.97 21.69 L17.09 21.06 L17.24 20.43 L17.41 19.81 L17.61 19.20 L17.84 18.60 L18.09 18.01 L18.36 17.43 L18.66 16.86 L18.99 16.30 L19.33 15.76 L19.70 15.23 L20.09 14.72 L20.51 14.23 L20.94 13.75 L21.39 13.30 L21.86 12.86 L22.35 12.44 L22.86 12.04 L23.38 11.67 L23.92 11.32 L24.47 10.99 L25.04 10.68 L25.62 10.40 L26.21 10.14 L26.81 9.91 L27.41 9.71 L28.03 9.53 L28.66 9.37 L29.29 9.24 L29.92 9.14 L30.56 9.07 L31.20 9.02 L31.84 9.00 L32.49 9.01 L33.13 9.04 L33.77 9.10 L34.41 9.19 L35.04 9.31 L35.67 9.45 L36.29 9.62 L36.90 9.81 L37.51 10.03 L38.10 10.27 L38.69 10.54 L39.26 10.84 L39.81 11.16 L40.36 11.50 L40.88 11.87 L41.39 12.26 L41.88 12.68 L42.36 13.11 L42.81 13.57 L43.24 14.04 L43.65 14.53 L44.03 15.04 L44.40 15.57 L44.74 16.11 L45.05 16.67 L45.34 17.23 L45.60 17.81 L45.84 18.40 L46.04 19.00 L46.23 19.60 L46.38 20.22 L46.51 20.83 L46.61 21.45 L46.68 22.08 L46.73 22.70 L46.74 23.33 L46.73 23.95 L46.69 24.57 L46.63 25.19 L46.53 25.80 L46.42 26.40 L46.27 27.00 L46.10 27.59 L45.90 28.17 L45.68 28.74 L45.44 29.30 L45.17 29.84 L44.88 30.37 L44.57 30.88 L44.23 31.38 L43.88 31.87 L43.50 32.33 L43.11 32.78 L42.70 33.20 L42.28 33.61 L41.84 34.00 L41.38 34.37 L40.91 34.71 L40.43 35.03 L39.93 35.34 L39.43 35.61 L38.91 35.87 L38.39 36.10 L37.86 36.31 L37.32 36.49 L36.78 36.66 L36.24 36.79 L35.69 36.91 L35.14 37.00 L34.59 37.07 L34.04 37.11 L33.49 37.13 L32.94 37.13 L32.39 37.11 L31.85 37.06 L31.31 36.99 L30.78 36.91 L30.26 36.80 L29.74 36.67 L29.22 36.53 L28.72 36.36 L28.22 36.18 L27.72 36.00 L27.72 36.00 L28.23 36.15 L28.74 36.27 L29.26 36.36 L29.78 36.42 L30.30 36.46 L30.82 36.48 L31.34 36.47 L31.86 36.44 L32.37 36.38 L32.88 36.30 L33.38 36.20 L33.87 36.08 L34.36 35.94 L34.84 35.78 L35.31 35.59 L35.76 35.39 L36.21 35.17 L36.64 34.93 L37.07 34.68 L37.48 34.40 L37.87 34.12 L38.25 33.81 L38.62 33.50 L38.97 33.17 L39.30 32.82 L39.62 32.47 L39.92 32.10 L40.20 31.72 L40.47 31.34 L40.72 30.94 L40.95 30.54 L41.17 30.13 L41.36 29.71 L41.54 29.29 L41.70 28.86 L41.84 28.43 L41.97 27.99 L42.07 27.55 L42.16 27.11 L42.23 26.67 L42.28 26.23 L42.31 25.79 L42.32 25.35 L42.32 24.91 L42.30 24.47 L42.26 24.04 L42.21 23.61 L42.14 23.18 L42.05 22.76 L41.95 22.35 L41.83 21.94 L41.69 21.53 L41.54 21.14 L41.37 20.75 L41.19 20.36 L41.00 19.99 L40.79 19.63 L40.57 19.27 L40.33 18.93 L40.08 18.59 L39.82 18.27 L39.55 17.95 L39.27 17.65 L38.97 17.36 L38.67 17.08 L38.35 16.81 L38.03 16.56 L37.69 16.32 L37.35 16.09 L37.00 15.88 L36.64 15.67 L36.27 15.49 L35.90 15.31 L35.52 15.16 L35.13 15.02 L34.74 14.89 L34.34 14.79 L33.94 14.70 L33.54 14.62 L33.13 14.57 L32.72 14.53 L32.31 14.50 L31.90 14.50 L31.49 14.51 L31.08 14.54 L30.67 14.59 L30.27 14.66 L29.86 14.74 L29.46 14.84 L29.07 14.95 L28.68 15.08 L28.30 15.23 L27.92 15.40 L27.55 15.58 L27.19 15.77 L26.83 15.98 L26.49 16.21 L26.15 16.45 L25.83 16.70 L25.52 16.97 L25.22 17.25 L24.93 17.54 L24.65 17.84 L24.39 18.16 L24.14 18.48 L23.90 18.82 L23.68 19.17 L23.47 19.52 L23.28 19.89 L23.10 20.26 L22.94 20.64 L22.80 21.02 L22.67 21.41 L22.56 21.81 L22.47 22.21 L22.39 22.61 L22.33 23.02 L22.28 23.43 L22.26 23.84 L22.25 24.25Z";
const P_STEM = "M19.50 24.25V52.25";
const P_W = 5.5;
// visible box of the p (stem caps included)
const P_BOX = { x: 16.75, y: 9, w: 46.74 - 16.75, h: 55 - 9 };

const pGlyph = (fill, opacity = 1) => {
  const o = opacity < 1 ? ` opacity="${opacity}"` : "";
  return `<g${o}><path fill="${fill}" d="${P_BOWL}"/><path fill="none" stroke="${fill}" stroke-width="${P_W}" stroke-linecap="round" d="${P_STEM}"/></g>`;
};

// afterimage trails: older copies first, each fainter, the live p on top
const trails = {
  strobe: {
    title: "Strobe",
    note: "The p moving right, caught like a multiple-exposure photograph. Each earlier position is fainter, and the gaps shrink as the motion slows.",
    steps: [
      { dx: -15, dy: 0, o: 0.18 },
      { dx: -10.5, dy: 0, o: 0.42 },
      { dx: -5.5, dy: 0, o: 1 },
    ],
  },
  wake: {
    title: "Wake",
    note: "Only the stem leaves echoes: three blue strokes fading behind a whole p, like the trail of something that has just moved on.",
    stemOnly: true,
    steps: [
      { dx: -21, dy: 0, o: 0.2 },
      { dx: -14, dy: 0, o: 0.45 },
      { dx: -7, dy: 0, o: 1 },
    ],
  },
  rise: {
    title: "Rise",
    note: "The same afterimage as the block variant: the p moving up and to the right, the direction a send goes, leaving blue copies behind.",
    steps: [
      { dx: -11, dy: 11, o: 0.18 },
      { dx: -7.5, dy: 7.5, o: 0.42 },
      { dx: -4, dy: 4, o: 1 },
    ],
  },
  drop: {
    title: "Drop",
    note: "The p falling into place, its afterimages above it. A drop, like the app's old name, caught in the moment of landing.",
    steps: [
      { dx: 0, dy: -16, o: 0.18 },
      { dx: 0, dy: -11, o: 0.42 },
      { dx: 0, dy: -5.75, o: 1 },
    ],
  },
};

const trailBox = (t) => {
  const xs = [0, ...t.steps.map((s) => s.dx)];
  const ys = [0, ...t.steps.map((s) => s.dy)];
  const x0 = P_BOX.x + Math.min(...xs);
  const y0 = P_BOX.y + Math.min(...ys);
  return { x: x0, y: y0, w: P_BOX.x + P_BOX.w + Math.max(...xs) - x0, h: P_BOX.y + P_BOX.h + Math.max(...ys) - y0 };
};
// the stem's full height as a stroke from the bowl top to the descender, for stem-only echoes
const STEM_ECHO = "M19.50 11.75V52.25";
const echoGlyph = (t, fill, o) =>
  t.stemOnly
    ? `<path fill="none" stroke="${fill}" stroke-opacity="${o}" stroke-width="${P_W}" stroke-linecap="round" d="${STEM_ECHO}"/>`
    : pGlyph(fill, o);
const markBody = (t, { ink, blue }) =>
  t.steps.map((s) => `<g transform="translate(${s.dx} ${s.dy})">${echoGlyph(t, blue, s.o)}</g>`).join("") + pGlyph(ink);

// ---------- the lettering, derived from the p ----------
// Glyph space: baseline y = 0, x-height 28, stroke w. The bowl is the p's crescent, parameterised by weight.
const X = 28;
const bowlPoints = (w) => {
  // outer ellipse as drawn in the p; inner ellipse from the p's measured stroke profile
  // (left and top = w, right = 0.8w, bottom ≈ 0.115w), then pinched to a point at the tail.
  const ox = 15;
  const oy = 14.065;
  const ocx = 15;
  const ocy = -X / 2 + 0.07 - 0.07;
  const irx = (2 * ox - w - 0.8 * w) / 2;
  const icx = w + irx;
  const iry = (2 * oy - w - 0.115 * w) / 2;
  const icy = -2 * oy + 0.13 + w + iry;
  const top = ocy - oy;
  const shift = -X - top; // sit the bowl top on the x-height
  const t0 = Math.PI - Math.asin(1.18 / oy);
  const t1 = 2 * Math.PI + Math.acos((10.97 - ocx) / ox);
  const N = 160;
  const outer = [];
  const inner = [];
  for (let k = 0; k <= N; k++) {
    const t = t0 + ((t1 - t0) * k) / N;
    const o = [ocx + ox * Math.cos(t), ocy + oy * Math.sin(t) + shift];
    const i = [icx + irx * Math.cos(t), icy + iry * Math.sin(t) + shift];
    const u = (t - t0) / (t1 - t0);
    const pinch = u < 0.8 ? 1 : 1 - ((u - 0.8) / 0.2) ** 1.4;
    outer.push(o);
    inner.push([o[0] + (i[0] - o[0]) * pinch, o[1] + (i[1] - o[1]) * pinch]);
  }
  return [...outer, ...inner.reverse()];
};
const poly = (pts, mirrorW) =>
  `M${pts.map(([x, y]) => `${n(mirrorW === undefined ? x : mirrorW - x)} ${n(y)}`).join("L")}Z`;

export const lettering = (w = P_W) => {
  const bowl = bowlPoints(w);
  const BW = 30; // bowl width
  const h = w / 2;
  const joinY = -X / 2 + 1.18 - 0.07 + 0.07; // where the p's bowl meets its stem
  const stroke = (d) => ({ stroke: d });
  const fillP = (d) => ({ fill: d });
  const archRx = (BW - w) / 2;
  const archRy = X / 2 - h;
  const G = {
    p: { w: BW, parts: [fillP(poly(bowl)), stroke(`M${h} ${n(joinY)}V${n(15.25)}`)] },
    h: {
      w: BW,
      parts: [
        stroke(`M${h} ${n(-X * 1.52 + h)}V${-h}`),
        stroke(`M${h} ${-X / 2}A${n(archRx)} ${n(archRy)} 0 0 1 ${n(BW - h)} ${-X / 2}V${-h}`),
      ],
    },
    e: (() => {
      const yb = joinY;
      const t = w * 0.92;
      const yt = yb - t / 2;
      const ybt = yb + t / 2;
      const ox = 15;
      const oy = 14.065;
      // the bar's right end follows the bowl's outer curve exactly, so the join has no step
      const ocy = -X / 2 + 0.065;
      const xAt = (y) => 15 + ox * Math.sqrt(Math.max(0, 1 - ((y - ocy) / oy) ** 2));
      const edge = Array.from({ length: 9 }, (_, k) => {
        const y = yt + ((ybt - yt) * k) / 8;
        return `L${n(xAt(y))} ${n(y)}`;
      }).join("");
      return {
        w: BW,
        parts: [fillP(poly(bowl, BW)), fillP(`M${n(w * 0.5)} ${n(yt)}${edge}L${n(w * 0.5)} ${n(ybt)}Z`)],
      };
    })(),
    m: (() => {
      const rx = 9.4;
      const c1 = h + 2 * rx;
      const c2 = c1 + 2 * rx;
      return {
        w: c2 + h,
        parts: [
          stroke(`M${h} ${-X + h}V${-h}`),
          stroke(`M${h} ${-X / 2}A${rx} ${n(archRy)} 0 0 1 ${n(c1)} ${-X / 2}V${-h}`),
          stroke(`M${n(c1)} ${-X / 2}A${rx} ${n(archRy)} 0 0 1 ${n(c2)} ${-X / 2}V${-h}`),
        ],
      };
    })(),
    r: (() => {
      const cx = h + archRx;
      const a = (-58 * Math.PI) / 180;
      const ex = cx + archRx * Math.cos(a);
      const ey = -X / 2 + archRy * Math.sin(a);
      return {
        w: ex + h,
        open: true,
        parts: [stroke(`M${h} ${-X + h}V${-h}`), stroke(`M${h} ${-X / 2}A${n(archRx)} ${n(archRy)} 0 0 1 ${n(ex)} ${n(ey)}`)],
      };
    })(),
    a: { w: BW, parts: [fillP(poly(bowl, BW)), stroke(`M${BW - h} ${-X + h}V${-h}`)] },
  };
  return { G, w, asc: -X * 1.52, dsc: 15.25 + h };
};

export const setWordmark = (w = P_W, gap = 6.2) => {
  const L = lettering(w);
  const word = "phemera";
  let x = 0;
  const placed = [];
  [...word].forEach((ch, i) => {
    const g = L.G[ch];
    if (i > 0) x += L.G[word[i - 1]].open ? gap * 0.45 : gap;
    placed.push({ x, g });
    x += g.w;
  });
  const body = (fill) =>
    placed
      .map(({ x: gx, g }) =>
        g.parts
          .map((p) =>
            p.fill
              ? `<path transform="translate(${n(gx)} 0)" fill="${fill}" d="${p.fill}"/>`
              : `<path transform="translate(${n(gx)} 0)" fill="none" stroke="${fill}" stroke-width="${w}" stroke-linecap="round" d="${p.stroke}"/>`
          )
          .join("")
      )
      .join("");
  return { body, width: x, top: L.asc, bottom: L.dsc };
};

// ---------- files ----------
const head = (vb, w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${n(w)}" height="${n(h)}" role="img" aria-label="Phemera"><title>Phemera</title>`;
const LIGHT = { ink: INK, blue: BLUE };
const DARK = { ink: PAPER, blue: BLUE };

const wordmark = setWordmark();
const wmFile = (fill) => {
  const h = wordmark.bottom - wordmark.top;
  return `${head(`0 ${n(wordmark.top)} ${n(wordmark.width)} ${n(h)}`, wordmark.width * 4, h * 4)}${wordmark.body(fill)}</svg>\n`;
};
writeFileSync(`${OUT}/phemera-wordmark.svg`, wmFile(INK));
writeFileSync(`${OUT}/phemera-wordmark-white.svg`, wmFile(PAPER));

for (const [id, t] of Object.entries(trails)) {
  const b = trailBox(t);
  const mark = (theme) => `${head(`${n(b.x)} ${n(b.y)} ${n(b.w)} ${n(b.h)}`, b.w * 4, b.h * 4)}${markBody(t, theme)}</svg>\n`;
  // lockup: the live p's x-height matches the wordmark's cap-to-baseline span, scaled by the mark's own x-height (28)
  const logo = (theme) => {
    const s = 1.55; // mark p at 1.55× the wordmark's x-height
    const pad = 0;
    const mw = b.w * s;
    const space = 11;
    // align the mark's baseline (p bowl bottom ≈ y 37) with the wordmark baseline (0)
    const tx = -b.x * s;
    const ty = -37 * s;
    const top = Math.min(wordmark.top, b.y * s + ty);
    const bottom = Math.max(wordmark.bottom, (b.y + b.h) * s + ty);
    const total = mw + space + wordmark.width;
    return `${head(`${-pad} ${n(top)} ${n(total)} ${n(bottom - top)}`, total * 4, (bottom - top) * 4)}<g transform="translate(${n(tx)} ${n(ty)}) scale(${s})">${markBody(t, theme)}</g><g transform="translate(${n(mw + space)} 0)">${wordmark.body(theme.ink)}</g></svg>\n`;
  };
  const icon = () => {
    const k = 560 / Math.sqrt(b.w * b.h);
    const tx = 512 - (b.x + b.w / 2) * k;
    const ty = 512 - (b.y + b.h / 2) * k;
    return `${head("0 0 1024 1024", 1024, 1024)}<rect width="1024" height="1024" rx="230" fill="${INK}"/><g transform="translate(${n(tx)} ${n(ty)}) scale(${n(k)})">${markBody(t, DARK)}</g></svg>\n`;
  };
  writeFileSync(`${OUT}/phemera-${id}-mark.svg`, mark(LIGHT));
  writeFileSync(`${OUT}/phemera-${id}-mark-white.svg`, mark(DARK));
  writeFileSync(`${OUT}/phemera-${id}-logo.svg`, logo(LIGHT));
  writeFileSync(`${OUT}/phemera-${id}-logo-dark.svg`, logo(DARK));
  writeFileSync(`${OUT}/phemera-${id}-app-icon.svg`, icon());
}
writeFileSync(`${OUT}/remix.json`, JSON.stringify(Object.entries(trails).map(([id, t]) => ({ id, title: t.title, note: t.note })), null, 2));
console.log("ok");
