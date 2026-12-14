// Open Graph cards (1200×630) for the public pages, from the shipped brand
// files in public/brand and the site's own Inter. Run from this folder:
// `nub og.mjs` → writes ../../public/og/*.png.
// Rasterized with the Playwright CLI, so nothing is added to the project.
// Page titles and descriptions live in src/lib/seo.ts; keep the copy here
// short enough to read at feed size.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const WEB = resolve(import.meta.dirname, "../..");
const OUT = join(WEB, "public/og");
const WORK = join(tmpdir(), "phemera-og");
const PLAYWRIGHT = "playwright@1.63.0";

const INK = "#0a0a0a";
const PAPER = "#fafafa";

const read = (path) => readFileSync(join(WEB, path), "utf8");
const inline = (svg) => svg.replace(/<title>.*?<\/title>/u, "").replace(/ role="img" aria-label="[^"]*"/u, "");
const font = readFileSync(
  join(WEB, "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")
).toString("base64");

const brand = {
  dark: {
    mark: inline(read("public/brand/phemera-mark-white.svg")),
    word: inline(read("public/brand/phemera-wordmark-white.svg")),
  },
  light: {
    mark: inline(read("public/brand/phemera-mark.svg")),
    word: inline(read("public/brand/phemera-wordmark.svg")),
  },
};

const cards = [
  {
    file: "home",
    line: "Nearby or by link, right in your browser.",
    theme: "dark",
    title: "Share files and messages, encrypted end to end.",
  },
  {
    file: "about",
    line: "Encrypted on your device. No account email needed.",
    theme: "light",
    title: "Sharing, with privacy built in.",
  },
  {
    file: "pricing",
    line: "Saved devices, links, bigger files and your team.",
    theme: "light",
    title: "Free nearby. Plans for everything farther.",
  },
  {
    file: "privacy",
    line: "What we collect, and what we can’t read.",
    theme: "light",
    title: "Privacy notice",
  },
  {
    file: "privacidad",
    line: "Qué datos tratamos y cuáles no podemos leer.",
    theme: "light",
    title: "Aviso de privacidad",
  },
  {
    file: "terms",
    line: "The rules for sharing, and how plans work.",
    theme: "light",
    title: "Terms of service",
  },
  {
    file: "terminos",
    line: "Las reglas para compartir y cómo funcionan los planes.",
    theme: "light",
    title: "Términos del servicio",
  },
  {
    file: "security",
    line: "Every message and file is encrypted before upload.",
    theme: "light",
    title: "Security is not a mode.",
  },
];

const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

// The mark is the one accent: the block moving up and to the right, its
// afterimages trailing down-left in the shader blue, bleeding off the edge.
const page = ({ title, line, theme, file }) => {
  const lang = file === "privacidad" || file === "terminos" ? "es" : "en";
  const dark = theme === "dark";
  const ground = dark ? INK : PAPER;
  const ink = dark ? PAPER : INK;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; overflow: hidden; }
body { background: ${ground}; color: ${ink}; font-family: Inter, sans-serif; position: relative; }
.word { position: absolute; left: 80px; top: 76px; height: 40px; }
.word svg { height: 40px; width: auto; display: block; }
.mark { position: absolute; right: -40px; top: 104px; width: 420px; height: 420px; }
.mark svg { width: 100%; height: 100%; display: block; }
.copy { position: absolute; left: 80px; bottom: 80px; width: 700px; display: flex; flex-direction: column; gap: 22px; }
h1 { font-size: 64px; line-height: 1.05; font-weight: 640; letter-spacing: -0.03em; text-wrap: balance; }
p { font-size: 27px; line-height: 1.3; text-wrap: pretty; font-weight: 420; letter-spacing: -0.01em; color: color-mix(in srgb, ${ink} 64%, ${ground}); }
</style></head><body>
<div class="word">${brand[theme].word}</div>
<div class="mark">${brand[theme].mark}</div>
<div class="copy"><h1>${escape(title)}</h1><p>${escape(line)}</p></div>
</body></html>`;
};

rmSync(WORK, { force: true, recursive: true });
mkdirSync(WORK, { recursive: true });
mkdirSync(OUT, { recursive: true });

// `nub og.mjs pricing` renders one card; without a name, all of them.
const only = process.argv[2];
const wanted = cards.filter((card) => !only || card.file === only);

for (const card of wanted) {
  const html = join(WORK, `${card.file}.html`);
  writeFileSync(html, page(card));
  execFileSync(
    "nubx",
    ["-y", PLAYWRIGHT, "screenshot", "--browser=chromium", "--viewport-size=1200,630", "--wait-for-timeout=400", `file://${html}`, join(OUT, `${card.file}.png`)],
    { stdio: "inherit" }
  );
}
console.log(`Wrote ${wanted.length} cards to ${OUT}`);
