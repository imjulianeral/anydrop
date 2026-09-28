import { writeFileSync, mkdirSync } from "node:fs";
import { makeLetters, setWord } from "./letters.mjs";
import { markParts } from "./mark.mjs";

export const GAPS = { "straight-straight": 20, "straight-round": 14, "round-straight": 14, "round-round": 9, "open-round": 3, "open-straight": 12 };

export const wordPaths = (opts) => {
  const L = makeLetters(opts);
  const set = setWord(L, "phemera", GAPS);
  const paths = set.glyphs.flatMap(({ x, g }) => g.paths.map((d) => ({ x, d })));
  return { paths, width: set.width, asc: L.asc, dsc: L.dsc, X: L.X };
};

// horizontal lockup in wordmark units; returns svg
export const lockupSvg = ({ word, mark, space = 62, ink = "#0b0b0c", trace, pad = 0 }) => {
  const w = wordPaths(word);
  const span = w.dsc - w.asc; // mark stem spans ascender to descender
  const mp = markParts(mark);
  const mh = mp.box.y1 - mp.box.y0;
  const s = span / mh;
  const mw = (mp.box.x1 - mp.box.x0) * s;
  const tx = -mp.box.x0 * s;
  const ty = w.asc - mp.box.y0 * s;
  const wx = mw + space;
  const total = wx + w.width;
  const vb = `${-pad} ${w.asc - pad} ${total + 2 * pad} ${span + 2 * pad}`;
  const markG = `<g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${s.toFixed(5)})"><path d="${mp.solid}"/><path d="${mp.trace}"${trace ? ` fill="${trace}"` : ""}/><path d="${mp.stem}"/></g>`;
  const wordG = `<g transform="translate(${wx.toFixed(3)} 0)">${w.paths.map(({ x, d }) => `<path fill-rule="evenodd" transform="translate(${x} 0)" d="${d}"/>`).join("")}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><g fill="${ink}">${markG}${wordG}</g></svg>`;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync("l1", { recursive: true });
  const mark = { R: 31, W: 11, h: 1.4, g: 2 };
  const base = { k: 0.7, Rx: 47, Rn: 43, Rm: 38, gap: 4, asc: -132, dsc: 34 };
  writeFileSync("l1/a-w16.svg", lockupSvg({ word: { ...base }, mark, pad: 20 }));
  writeFileSync("l1/b-w19.svg", lockupSvg({ word: { ...base, W: 19, H: 16.5, gap: 4 }, mark, pad: 20 }));
  writeFileSync("l1/c-w19-k62.svg", lockupSvg({ word: { ...base, k: 0.62, Rx: 48, Rn: 44, Rm: 40, W: 19, H: 16.5 }, mark, pad: 20 }));
  writeFileSync("l1/d-w19-dark.svg", lockupSvg({ word: { ...base, W: 19, H: 16.5 }, mark, ink: "#f2f2f3", trace: "#c6ff3a", pad: 20 }));
}
