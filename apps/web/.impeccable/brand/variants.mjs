// Six blue variants of the Phemera identity, using the shader blue (#47a6ff, colorMid in share-app.tsx).
// One keeps the Greek φ; the other five are new marks. The wordmark is shared.
// Run from this folder: `nub variants.mjs` → writes variants/*.svg
import { mkdirSync, writeFileSync } from "node:fs";
import { wordPaths } from "./lockup.mjs";
import { markParts } from "./mark.mjs";

const OUT = "variants";
mkdirSync(OUT, { recursive: true });

const INK = "#0a0a0a";
const PAPER = "#fafafa";
const BLUE = "#47a6ff";
const WORD = { k: 0.7, Rx: 47, Rn: 43, Rm: 38, gap: 4, W: 19, H: 16.5, asc: -132, dsc: 34, bar: { y: -52, t: 14 } };

const n = (v) => Number(v.toFixed(3));
const path = (fill, d) => `<path fill="${fill}" d="${d}"/>`;

// Each variant: body(theme) → SVG elements in a 0–100 mark space, plus its bounding box.
// theme: { ink, blue } where ink is the neutral for the current surface.

// 1. Keyline: the φ, with its axis (the link that carries the key) in blue.
const phi = markParts({ R: 31, W: 11, h: 1.6, g: 2 });
const keyline = {
  title: "Keyline",
  note: "The Greek φ from ἐφήμερος. Half its ring is solid, half is a trace, and the axis between them turns blue: the link that carries the key.",
  box: { x: phi.box.x0, y: phi.box.y0, w: phi.box.x1 - phi.box.x0, h: phi.box.y1 - phi.box.y0 },
  body: ({ ink, blue }) => path(ink, phi.solid) + path(ink, phi.trace) + path(blue, phi.stem),
};

// 2. Slashes: the // every link starts with. The second stroke is already thinning out.
const SLANT = 0.36;
const slash = (x, w, y0 = 8, y1 = 92) => {
  const dx = (y1 - y0) * SLANT;
  return `M${n(x + dx)} ${y0}H${n(x + dx + w)}L${n(x + w)} ${y1}H${n(x)}Z`;
};
const slashes = {
  title: "Slashes",
  note: "The // that starts every link. One stroke is solid; the second is thin and blue, already fading out.",
  box: { x: 14, y: 8, w: 46 + 5 + 84 * SLANT - 14, h: 84 },
  body: ({ ink, blue }) => path(ink, slash(14, 16)) + path(blue, slash(46, 5)),
};

// 3. Zeno: each square half the last, stepping away along the send diagonal. It never quite arrives.
const zenoSquares = (() => {
  const out = [];
  let s = 46;
  let x = 8;
  let y = 46;
  const g = 2.2;
  for (let i = 0; i < 5; i++) {
    out.push({ x, y, s });
    const ns = s / 2;
    x += s + g;
    y -= ns + g;
    s = ns;
  }
  return out;
})();
const zBox = (() => {
  const x0 = Math.min(...zenoSquares.map((q) => q.x));
  const y0 = Math.min(...zenoSquares.map((q) => q.y));
  const x1 = Math.max(...zenoSquares.map((q) => q.x + q.s));
  const y1 = Math.max(...zenoSquares.map((q) => q.y + q.s));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
})();
const zeno = {
  title: "Zeno",
  note: "A block of data, then copies of it that halve and step away. Like Zeno's paradox, the last step never quite arrives.",
  box: zBox,
  // half its box is empty sky, so it needs more size to carry the same weight
  optical: 1.3,
  body: ({ ink, blue }) =>
    zenoSquares.map((q, i) => path(i === 0 ? ink : blue, `M${n(q.x)} ${n(q.y)}h${n(q.s)}v${n(q.s)}h${n(-q.s)}Z`)).join(""),
};

// 4. Visor: a disc split by a scan line that leaves through its right edge.
const visor = (() => {
  const cx = 44;
  const cy = 50;
  const r = 36;
  const y0 = 47;
  const y1 = 53;
  const gap = 2.2;
  const hx = (y) => Math.sqrt(r * r - (y - cy) ** 2);
  const ta = y0 - gap;
  const bb = y1 + gap;
  const top = `M${n(cx - hx(ta))} ${ta}A${r} ${r} 0 0 1 ${n(cx + hx(ta))} ${ta}Z`;
  const bot = `M${n(cx + hx(bb))} ${bb}A${r} ${r} 0 0 1 ${n(cx - hx(bb))} ${bb}Z`;
  const line = `M${n(cx - hx(y0))} ${y0}H98V${y1}H${n(cx - hx(y0))}Z`;
  return {
    title: "Visor",
    note: "A closed body with one scan line out. It is the slit a message leaves through, and the visor of a night city.",
    box: { x: cx - r, y: cy - r, w: 98 - (cx - r), h: 2 * r },
    body: ({ ink, blue }) => path(ink, top) + path(ink, bot) + path(blue, line),
  };
})();

// 5. Halves: the content and its key, cut apart on the diagonal. The key half is already leaving.
const HG = 4.5;
const halves = {
  title: "Halves",
  note: "A square cut on the diagonal: the content, and the key that opens it. The blue half has already moved off along the cut.",
  box: { x: 12, y: 12 - HG, w: 88 + HG - 12, h: 88 - (12 - HG) },
  body: ({ ink, blue }) => path(ink, "M12 20V88H80Z") + path(blue, `M${n(20 + HG)} ${n(12 - HG)}H${n(88 + HG)}V${n(80 - HG)}Z`),
};

// 6. Cone: past and future light cones meeting at the present. The gap between them is now.
const CG = 3.2;
const cone = {
  title: "Cone",
  note: "The physicist's light cone: past below, future above. They meet only at the present, and the gap between them is the moment Phemera lives in.",
  box: { x: 16, y: 10, w: 68, h: 80 },
  body: ({ ink, blue }) => path(blue, `M16 10H84L50 ${50 - CG}Z`) + path(ink, `M50 ${50 + CG}L84 90H16Z`),
};

// ---------- Dissolve family: pixel and echo readings ----------
// Ordered dithering (4×4 Bayer) keeps the pixel fade deterministic and crisp, never random noise.
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
const dithered = (i, j, density) => density > (BAYER[((j % 4) + 4) % 4][((i % 4) + 4) % 4] + 0.5) / 16;
const cells = (list) => list.map(({ x, y, s }) => `M${n(x)} ${n(y)}h${n(s)}v${n(s)}h${n(-s)}Z`).join("");

// 7. Bayer: the φ again, but its trace half is a ring of pixels thinning out from top to bottom.
const bayer = (() => {
  const c = 3.4;
  const Ro = 36.5;
  const Ri = 25.5;
  const xMin = 57.5;
  const px = [];
  for (let j = 0; j * c < 100; j++) {
    for (let i = 0; i * c < 100; i++) {
      const x = 50 + (i - 15) * c;
      const y = 50 + (j - 15) * c;
      const mx = x + c / 2;
      const my = y + c / 2;
      const r = Math.hypot(mx - 50, my - 50);
      if (x < xMin || r < Ri || r > Ro) continue;
      const theta = (Math.atan2(my - 50, mx - 50) * 180) / Math.PI; // -90 top … 90 bottom
      const density = 1.08 - ((theta + 90) / 180) * 1.12;
      if (dithered(i, j, density)) px.push({ x: x + 0.3, y: y + 0.3, s: c - 0.6 });
    }
  }
  return {
    title: "Bayer",
    group: "dissolve",
    note: "The φ, with its fading half rebuilt as pixels that thin out from top to bottom through an ordered dither, the way a 1-bit screen fades.",
    box: { x: phi.box.x0, y: phi.box.y0, w: phi.box.x1 - phi.box.x0, h: phi.box.y1 - phi.box.y0 },
    body: ({ ink, blue }) => path(ink, phi.solid) + path(ink, cells(px)) + path(blue, phi.stem),
  };
})();

// 8. Dither: a disc, solid on the left, dithering away to nothing on the right.
const dither = (() => {
  const r = 38;
  const c = 4.75;
  const px = [];
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < 8; i++) {
      const x = 50 + i * c;
      const y = 12 + j * c;
      if (Math.hypot(x + c / 2 - 50, y + c / 2 - 50) > r) continue;
      const density = 1 - ((i + 0.5) / 8) * 1.04;
      if (dithered(i, j, density)) px.push({ x: x + 0.35, y: y + 0.35, s: c - 0.7 });
    }
  }
  return {
    title: "Dither",
    group: "dissolve",
    note: "A disc, solid on the left and dithering to nothing on the right. The pixels that are left are the blue ones, the part still on its way.",
    box: { x: 12, y: 12, w: 76, h: 76 },
    body: ({ ink, blue }) => path(ink, "M50 12A38 38 0 0 0 50 88Z") + path(blue, cells(px)),
  };
})();

// 9. Echo: the // again, the second stroke now a decaying echo — each copy half as heavy, a little further out.
const echo = (() => {
  const widths = [7, 3.5, 1.75];
  const gaps = [7, 8, 9];
  let x = 14 + 16;
  const strokes = widths.map((w, i) => {
    x += gaps[i];
    const d = slash(x, w);
    x += w;
    return d;
  });
  return {
    title: "Echo",
    group: "dissolve",
    note: "The link's slash, followed by its echoes. Each one is half as heavy and a little further out, like a signal ringing down.",
    box: { x: 14, y: 8, w: x + 84 * SLANT - 14, h: 84 },
    body: ({ ink, blue }) => path(ink, slash(14, 16)) + strokes.map((d) => path(blue, d)).join(""),
  };
})();

// 10. Afterimage: a block moving up and right, leaving fading copies of itself behind.
const afterimage = (() => {
  const s = 44;
  const steps = [
    { dx: -24, o: 0.22 },
    { dx: -17, o: 0.45 },
    { dx: -9, o: 1 },
  ];
  const sq = (dx) => `M${n(40 + dx)} ${n(16 - dx)}h${s}v${s}h${-s}Z`;
  return {
    title: "Afterimage",
    group: "dissolve",
    note: "A block of data moving up and to the right, with fading copies of where it just was. The afterimage on a phosphor screen, in blue.",
    box: { x: 16, y: 16, w: 68, h: 68 },
    body: ({ ink, blue }) =>
      steps.map(({ dx, o }) => `<path fill="${blue}" fill-opacity="${o}" d="${sq(dx)}"/>`).join("") + path(ink, sq(0)),
  };
})();

// 11. Sublimate: a solid block whose far corner breaks into pixels and lifts off.
const sublimate = (() => {
  const c = 6;
  const core = [];
  const px = [];
  for (let j = -2; j < 12; j++) {
    for (let i = 0; i < 14; i++) {
      const x = 14 + i * c;
      const y = 14 + j * c;
      const u = (i + 0.5) / 12;
      const v = 1 - (j + 0.5) / 12;
      const t = (u + v) / 2; // 0 bottom-left … 1 top-right
      const inside = i < 12 && j >= 0;
      if (inside && t < 0.56) {
        core.push({ x, y, s: c + 0.02 });
        continue;
      }
      // inside: fade across the far corner; outside: only a few pixels lifting off that corner
      const fade = inside ? 0.94 - (t - 0.56) / 0.42 : 0;
      const lift = !inside && t > 0.92 && t < 1.1 ? 0.22 : 0;
      const density = Math.max(fade, lift);
      if (dithered(i, j, density)) px.push({ x: x + 0.6, y: y + 0.6, s: c - 1.2 });
    }
  }
  const all = [...core, ...px];
  const x0 = Math.min(...all.map((q) => q.x));
  const y0 = Math.min(...all.map((q) => q.y));
  const x1 = Math.max(...all.map((q) => q.x + q.s));
  const y1 = Math.max(...all.map((q) => q.y + q.s));
  return {
    title: "Sublimate",
    group: "dissolve",
    note: "A solid block whose far corner turns to pixels and lifts off, the way ice goes straight to vapour. The core stays solid while the edge goes.",
    box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    body: ({ ink, blue }) => path(ink, cells(core)) + path(blue, cells(px)),
  };
})();

const variants = { keyline, slashes, zeno, visor, halves, cone, bayer, dither, echo, afterimage, sublimate };

const head = (vb, w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${n(w)}" height="${n(h)}" role="img" aria-label="Phemera"><title>Phemera</title>`;

const wp = wordPaths(WORD);
const WB = { y: wp.asc, w: wp.width, h: wp.dsc - wp.asc };
const word = (fill) =>
  `<g fill="${fill}">${wp.paths.map(({ x, d }) => `<path fill-rule="evenodd" transform="translate(${n(x)} 0)" d="${d}"/>`).join("")}</g>`;
// marks differ in proportion, so size them by visual mass (geometric mean), not height
const optical = (v) => Math.sqrt(v.box.w * v.box.h) / (v.optical ?? 1);

const markFile = (v, theme) => {
  const b = v.box;
  return `${head(`${n(b.x)} ${n(b.y)} ${n(b.w)} ${n(b.h)}`, b.w * 2, b.h * 2)}${v.body(theme)}</svg>\n`;
};

const logoFile = (v, theme) => {
  const b = v.box;
  const s = 150 / optical(v);
  const space = 64;
  const markW = b.w * s;
  const markH = b.h * s;
  const midY = (WB.y + WB.y + WB.h) / 2;
  const top = Math.min(WB.y, midY - markH / 2);
  const bottom = Math.max(WB.y + WB.h, midY + markH / 2);
  const total = markW + space + WB.w;
  const mark = `<g transform="translate(${n(-b.x * s)} ${n(midY - markH / 2 - b.y * s)}) scale(${n(s)})">${v.body(theme)}</g>`;
  return `${head(`0 ${n(top)} ${n(total)} ${n(bottom - top)}`, total, bottom - top)}${mark}<g transform="translate(${n(markW + space)} 0)">${word(theme.ink)}</g></svg>\n`;
};

const iconFile = (v) => {
  const b = v.box;
  const k = (560 * Math.sqrt(v.optical ?? 1)) / Math.sqrt(b.w * b.h);
  const tx = 512 - (b.x + b.w / 2) * k;
  const ty = 512 - (b.y + b.h / 2) * k;
  return `${head("0 0 1024 1024", 1024, 1024)}<rect width="1024" height="1024" rx="230" fill="${INK}"/><g transform="translate(${n(tx)} ${n(ty)}) scale(${n(k)})">${v.body({ ink: PAPER, blue: BLUE })}</g></svg>\n`;
};

const LIGHT = { ink: INK, blue: BLUE };
const DARK = { ink: PAPER, blue: BLUE };

for (const [id, v] of Object.entries(variants)) {
  const files = {
    mark: markFile(v, LIGHT),
    "mark-white": markFile(v, DARK),
    logo: logoFile(v, LIGHT),
    "logo-dark": logoFile(v, DARK),
    "app-icon": iconFile(v),
  };
  for (const [kind, body] of Object.entries(files)) writeFileSync(`${OUT}/phemera-${id}-${kind}.svg`, body);
}
writeFileSync(
  `${OUT}/variants.json`,
  JSON.stringify(Object.entries(variants).map(([id, v]) => ({ id, title: v.title, note: v.note, group: v.group ?? "marks" })), null, 2)
);
console.log(Object.keys(variants).length, "variants");

// ---------- ship: `nub variants.mjs --ship` installs the Afterimage kit into the app ----------
if (process.argv.includes("--ship")) {
  const v = afterimage;
  const PUB = "../../public";
  const kit = {
    "phemera-mark.svg": markFile(v, LIGHT),
    "phemera-mark-white.svg": markFile(v, DARK),
    "phemera-logo.svg": logoFile(v, LIGHT),
    "phemera-logo-white.svg": logoFile(v, DARK),
    "phemera-app-icon.svg": iconFile(v),
    "phemera-wordmark.svg": `${head(`0 ${WB.y} ${n(WB.w)} ${WB.h}`, WB.w, WB.h)}${word(INK)}</svg>\n`,
    "phemera-wordmark-white.svg": `${head(`0 ${WB.y} ${n(WB.w)} ${WB.h}`, WB.w, WB.h)}${word(PAPER)}</svg>\n`,
  };
  for (const [name, body] of Object.entries(kit)) writeFileSync(`${PUB}/brand/${name}`, body);
  // full-bleed icon source for PNG export (the OS applies its own mask)
  writeFileSync("remix/_icon-fullbleed.svg", iconFile(v).replace(' rx="230"', ""));
  // favicon: follows the browser theme; the live block flips ink/paper, the afterimages stay blue
  const b = v.box;
  const pad = 2;
  // Animated: the block holds still while its copies fade oldest-first, then return newest-first, as if it
  // has just emitted a fresh trail. Frame 0 is the full logo, so browsers that don't animate favicons
  // (Chrome, Safari) still show the complete mark. Firefox plays the loop; reduced motion stops it.
  let echo = 0;
  const fav = v
    .body({ ink: "var(--i)", blue: BLUE })
    .replaceAll('fill="var(--i)"', 'class="i"')
    .replaceAll(`fill="${BLUE}"`, () => `class="e${++echo}" fill="${BLUE}"`);
  // per copy (e1 oldest … e3 newest): [fade-out start, fade-out end, return start, return end] in % of the loop
  const beats = { e1: [40, 50, 82, 90], e2: [48, 58, 76, 84], e3: [56, 66, 70, 78] };
  const keyframes = Object.entries(beats)
    .map(
      ([cls, [a, bOut, c, d]]) =>
        `@keyframes ${cls}{0%,${a}%{opacity:1}${bOut}%,${c}%{opacity:0}${d}%,100%{opacity:1}}.${cls}{animation:${cls} 3.6s cubic-bezier(.4,0,.2,1) infinite}`
    )
    .join("");
  writeFileSync(
    `${PUB}/favicon.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(b.x - pad)} ${n(b.y - pad)} ${n(b.w + 2 * pad)} ${n(b.h + 2 * pad)}"><style>.i{fill:${INK}}@media (prefers-color-scheme:dark){.i{fill:${PAPER}}}${keyframes}@media (prefers-reduced-motion:reduce){.e1,.e2,.e3{animation:none}}</style>${fav}</svg>\n`
  );
  // the logo as an inline React component: the live block and the wordmark take the theme's text colour,
  // the afterimages keep the shader blue
  const lb = v.box;
  const ls = 150 / optical(v);
  const lMarkW = lb.w * ls;
  const lMarkH = lb.h * ls;
  const lMid = WB.y + WB.h / 2;
  const lTop = Math.min(WB.y, lMid - lMarkH / 2);
  const lBottom = Math.max(WB.y + WB.h, lMid + lMarkH / 2);
  const lTotal = lMarkW + 64 + WB.w;
  const markSvg = v.body({ ink: "INK", blue: "BLUE" });
  const tags = [...markSvg.matchAll(/<path ([^>]*)\/>/g)].map((m) => m[1]);
  const echoes = tags
    .filter((t) => t.includes('fill="BLUE"'))
    .map((t) => {
      const o = t.match(/fill-opacity="([^"]+)"/)[1];
      const d = t.match(/ d="([^"]+)"/)[1];
      return `          <path fillOpacity={${o}} d="${d}" />`;
    })
    .join("\n");
  const live = tags
    .filter((t) => t.includes('fill="INK"'))
    .map((t) => `        <path d="${t.match(/ d="([^"]+)"/)[1]}" />`)
    .join("\n");
  const wordPathsJsx = wp.paths
    .map(({ x, d }) => `        <path fillRule="evenodd" transform="translate(${n(x)} 0)" d="${d}" />`)
    .join("\n");
  writeFileSync(
    "../../src/components/phemera-logo.tsx",
    `// Generated by .impeccable/brand/variants.mjs --ship. Edit the generator, not this file.
export function PhemeraLogo({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 ${n(lTop)} ${n(lTotal)} ${n(lBottom - lTop)}"
      fill="currentColor"
      className={className}
    >
      <title>Phemera</title>
      <g transform="translate(${n(-lb.x * ls)} ${n(lMid - lMarkH / 2 - lb.y * ls)}) scale(${n(ls)})">
        <g
          // oxlint-disable-next-line shadcn/no-raw-colors -- brand accent: colorMid of the share backdrop shader.
          fill="${BLUE}"
        >
${echoes}
        </g>
${live}
      </g>
      <g transform="translate(${n(lMarkW + 64)} 0)">
${wordPathsJsx}
      </g>
    </svg>
  );
}
`
  );
  console.log("shipped");
}
