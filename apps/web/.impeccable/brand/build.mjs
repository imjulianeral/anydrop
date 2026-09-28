// Phemera identity generator. Run from this folder: `nub build.mjs out`, then copy
// out/phemera-*.svg and icon-{192,512,1024}.png to public/brand/, and favicon.svg,
// favicon.ico and apple-touch-icon.png to public/ (PNG and ICO exports use rsvg-convert and magick).
import { mkdirSync, writeFileSync } from "node:fs";
import { markParts } from "./mark.mjs";
import { wordPaths } from "./lockup.mjs";

const OUT = process.argv[2] ?? "out";
mkdirSync(OUT, { recursive: true });

const INK = "#0a0a0a";
const PAPER = "#fafafa";
const PHOSPHOR = "#c5ff3d";

const MARK = { R: 31, W: 11, h: 1.6, g: 2 };
const WORD = { k: 0.7, Rx: 47, Rn: 43, Rm: 38, gap: 4, W: 19, H: 16.5, asc: -132, dsc: 34, bar: { y: -52, t: 14 } };

const n = (v) => Number(v.toFixed(3));
const head = (vb, w, h) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}" role="img" aria-label="Phemera"><title>Phemera</title>`;

// ---------- mark ----------
const mp = markParts(MARK);
const MB = { x: mp.box.x0, y: mp.box.y0, w: mp.box.x1 - mp.box.x0, h: mp.box.y1 - mp.box.y0 };
const markBody = ({ ink, trace }) =>
  `<path fill="${ink}" d="${mp.solid}"/><path fill="${trace ?? ink}" d="${mp.trace}"/><path fill="${ink}" d="${mp.stem}"/>`;
const markFile = (c) => `${head(`${n(MB.x)} ${n(MB.y)} ${n(MB.w)} ${n(MB.h)}`, n(MB.w * 2), n(MB.h * 2))}${markBody(c)}</svg>\n`;

// ---------- wordmark ----------
const wp = wordPaths(WORD);
const WB = { x: 0, y: wp.asc, w: wp.width, h: wp.dsc - wp.asc };
const wordBody = (ink) =>
  `<g fill="${ink}">${wp.paths.map(({ x, d }) => `<path fill-rule="evenodd" transform="translate(${n(x)} 0)" d="${d}"/>`).join("")}</g>`;
const wordFile = (ink) => `${head(`0 ${WB.y} ${n(WB.w)} ${WB.h}`, n(WB.w), WB.h)}${wordBody(ink)}</svg>\n`;

// ---------- horizontal logo: mark stem spans ascender to descender ----------
const s = WB.h / MB.h;
const markInLock = (c) =>
  `<g transform="translate(${n(-MB.x * s)} ${n(WB.y - MB.y * s)}) scale(${n(s)})">${markBody(c)}</g>`;
const SPACE = 64;
const lockW = MB.w * s + SPACE + WB.w;
const logoFile = (c) =>
  `${head(`0 ${WB.y} ${n(lockW)} ${WB.h}`, n(lockW), WB.h)}${markInLock(c)}<g transform="translate(${n(MB.w * s + SPACE)} 0)">${wordBody(c.ink)}</g></svg>\n`;

// ---------- stacked logo ----------
const stackMarkH = WB.h * 1.55;
const ss = stackMarkH / MB.h;
const stackGap = 70;
const stackW = Math.max(WB.w, MB.w * ss);
const stackH = stackMarkH + stackGap + WB.h;
const stackedFile = (c) => {
  const mx = (stackW - MB.w * ss) / 2 - MB.x * ss;
  const my = -MB.y * ss;
  const wx = (stackW - WB.w) / 2;
  const wy = stackMarkH + stackGap - WB.y;
  return `${head(`0 0 ${n(stackW)} ${n(stackH)}`, n(stackW), n(stackH))}<g transform="translate(${n(mx)} ${n(my)}) scale(${n(ss)})">${markBody(c)}</g><g transform="translate(${n(wx)} ${n(wy)})">${wordBody(c.ink)}</g></svg>\n`;
};

// ---------- app icon (1024 grid) ----------
const ICON_SCALE = 0.6; // mark height as share of the tile
const appBody = ({ tile = INK, rounded = true, trace = PHOSPHOR, hBoost = 1 }) => {
  const parts = markParts({ ...MARK, h: MARK.h * hBoost });
  const k = (1024 * ICON_SCALE) / MB.h;
  const tx = 512 - (MB.x + MB.w / 2) * k;
  const ty = 512 - (MB.y + MB.h / 2) * k;
  const bg = rounded ? `<rect width="1024" height="1024" rx="230" fill="${tile}"/>` : `<rect width="1024" height="1024" fill="${tile}"/>`;
  return `${bg}<g transform="translate(${n(tx)} ${n(ty)}) scale(${n(k)})"><path fill="${PAPER}" d="${parts.solid}"/><path fill="${trace}" d="${parts.trace}"/><path fill="${PAPER}" d="${parts.stem}"/></g>`;
};
const appFile = (o) => `${head("0 0 1024 1024", 1024, 1024)}${appBody(o)}</svg>\n`;

// ---------- favicon: optical cut for 16-32px, theme-aware ----------
const fav = markParts({ R: 31, W: 14, h: 5, g: 0, top: 4, bot: 96 });
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 92 92"><style>.i{fill:${INK}}.t{fill:${INK}}@media (prefers-color-scheme:dark){.i{fill:${PAPER}}.t{fill:${PHOSPHOR}}}</style><path class="i" d="${fav.solid}"/><path class="t" d="${fav.trace}"/><path class="i" d="${fav.stem}"/></svg>\n`;

// ---------- animated mark: the trace draws, holds, and is erased ----------
const Ro = MARK.R + MARK.W / 2;
const tr = Ro - MARK.h / 2;
const x1 = 50 + MARK.W / 2 + MARK.g;
const yy = Math.sqrt(tr * tr - (x1 - 50) ** 2);
const animated = `${head(`${n(MB.x)} ${n(MB.y)} ${n(MB.w)} ${n(MB.h)}`, n(MB.w * 2), n(MB.h * 2))}<style>
.i{fill:${INK}}.t{fill:none;stroke:${INK};stroke-width:${MARK.h};stroke-dasharray:1 1;animation:trace 3.6s cubic-bezier(.16,1,.3,1) infinite}
@keyframes trace{0%{stroke-dashoffset:1}38%,62%{stroke-dashoffset:0}100%{stroke-dashoffset:-1}}
@media (prefers-color-scheme:dark){.i{fill:${PAPER}}.t{stroke:${PHOSPHOR}}}
@media (prefers-reduced-motion:reduce){.t{animation:none;stroke-dashoffset:0}}
</style><path class="i" d="${mp.solid}"/><path class="t" pathLength="1" d="M${n(x1)} ${n(50 - yy)}A${n(tr)} ${n(tr)} 0 0 1 ${n(x1)} ${n(50 + yy)}"/><path class="i" d="${mp.stem}"/></svg>\n`;

const files = {
  "phemera-mark.svg": markFile({ ink: INK }),
  "phemera-mark-white.svg": markFile({ ink: PAPER }),
  "phemera-mark-signal.svg": markFile({ ink: PAPER, trace: PHOSPHOR }),
  "phemera-mark-animated.svg": animated,
  "phemera-wordmark.svg": wordFile(INK),
  "phemera-wordmark-white.svg": wordFile(PAPER),
  "phemera-logo.svg": logoFile({ ink: INK }),
  "phemera-logo-white.svg": logoFile({ ink: PAPER }),
  "phemera-logo-signal.svg": logoFile({ ink: PAPER, trace: PHOSPHOR }),
  "phemera-logo-stacked.svg": stackedFile({ ink: INK }),
  "phemera-logo-stacked-signal.svg": stackedFile({ ink: PAPER, trace: PHOSPHOR }),
  "phemera-app-icon.svg": appFile({}),
};
for (const [name, body] of Object.entries(files)) writeFileSync(`${OUT}/${name}`, body);
// sources for PNG export (full-bleed; the OS applies its own mask)
writeFileSync(`${OUT}/_app-icon-fullbleed.svg`, appFile({ rounded: false }));
writeFileSync(`${OUT}/_app-icon-fullbleed-small.svg`, appFile({ rounded: false, hBoost: 1.9 }));
writeFileSync(`${OUT}/_favicon.svg`, favicon);
console.log(Object.keys(files).length, "files");
