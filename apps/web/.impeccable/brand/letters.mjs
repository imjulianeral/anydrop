import { P, along, ellipse, pt, solve } from "./geo.mjs";

// Phemera lettering. y-down, baseline y=0, x-height at y=-X.
export const makeLetters = (o = {}) => {
  const X = o.X ?? 100;
  const W = o.W ?? 16; // vertical stroke
  const H = o.H ?? 14; // horizontal stroke (optically thinner)
  const os = o.os ?? 1.5; // round overshoot
  const k = o.k ?? 0.5523; // squircle factor
  const Rx = o.Rx ?? 50; // bowl half-width
  const Rm = o.Rm ?? 40; // m arch half-width
  const Rn = o.Rn ?? 46; // h / r arch half-width
  const asc = o.asc ?? -140;
  const dsc = o.dsc ?? 40;
  const cy = -X / 2;
  const Ry = X / 2 + os;
  const bar = o.bar ?? { y: -52, t: 13 };
  const aperture = o.aperture ?? -24;
  const rCut = o.rCut ?? 0.42;
  const g = o.gap ?? 0;
  const eBarGap = o.eBarGap ?? false;

  const outerEl = (cx, rx) => ellipse(cx, cy, rx, Ry, k);
  const innerEl = (cx, rx) => ellipse(cx, cy, rx - W, Ry - H, k);

  const ring = (cx, rx) => new P().full(outerEl(cx, rx)).full(innerEl(cx, rx), true).d;

  const arch = (cx, rx, legBottom = 0) => {
    const O = outerEl(cx, rx);
    const I = innerEl(cx, rx);
    if (g > 0) {
      const xl = cx - rx + W + g;
      const so = solve(O, 2, 0, xl);
      const si = solve(I, 2, 0, xl);
      return new P().M(pt(O, so)).C(along(O, so, 4)).L([cx + rx, legBottom]).L([cx + rx - W, legBottom]).L(pt(I, 0)).C(along(I, 4, si)).Z().d;
    }
    return new P()
      .M(pt(O, 2))
      .C(along(O, 2, 4))
      .L([cx + rx, legBottom])
      .L([cx + rx - W, legBottom])
      .L(pt(I, 0))
      .C(along(I, 4, 2))
      .Z().d;
  };

  const bowlLeftCut = (cx, rx) => {
    if (!g) return ring(cx, rx);
    const O = outerEl(cx, rx), I = innerEl(cx, rx);
    const xl = cx - rx + W + g;
    const sOt = solve(O, 2, 0, xl), sOb = solve(O, 1, 0, xl);
    const sIt = solve(I, 2, 0, xl), sIb = solve(I, 1, 0, xl);
    return new P().M(pt(O, sOt)).C(along(O, sOt, 4 + sOb)).L(pt(I, sIb)).C(along(I, 4 + sIb, sIt)).Z().d;
  };
  const bowlRightCut = (cx, rx) => {
    if (!g) return ring(cx, rx);
    const O = outerEl(cx, rx), I = innerEl(cx, rx);
    const xr = cx + rx - W - g;
    const sOb = solve(O, 0, 0, xr), sOt = solve(O, 3, 0, xr);
    const sIb = solve(I, 0, 0, xr), sIt = solve(I, 3, 0, xr);
    return new P().M(pt(O, sOb)).C(along(O, sOb, sOt)).L(pt(I, sIt)).C(along(I, sIt, sIb)).Z().d;
  };
  const L = {};
  L.p = () => ({
    paths: [new P().rect(0, -X, W, dsc).d, bowlLeftCut(Rx, Rx)],
    w: 2 * Rx,
    lsb: "straight",
    rsb: "round",
  });
  L.a = () => ({
    paths: [bowlRightCut(Rx, Rx), new P().rect(2 * Rx - W, -X, 2 * Rx, 0).d],
    w: 2 * Rx,
    lsb: "round",
    rsb: "straight",
  });
  L.h = () => ({
    paths: [new P().rect(0, asc, W, 0).d, arch(Rn, Rn)],
    w: 2 * Rn,
    lsb: "straight",
    rsb: "straight",
  });
  L.m = () => {
    const c1 = Rm;
    const c2 = 2 * Rm - W + Rm;
    return {
      paths: [new P().rect(0, -X, W, 0).d, arch(c1, Rm), arch(c2, Rm)],
      w: c2 + Rm,
      lsb: "straight",
      rsb: "straight",
    };
  };
  L.r = () => {
    const cx = Rn;
    const O = outerEl(cx, Rn);
    const I = innerEl(cx, Rn);
    const xc = cx + Rn * rCut;
    const so = solve(O, 3, 0, xc);
    const si = solve(I, 3, 0, xc);
    const xl = W + g;
    const s0 = g ? solve(O, 2, 0, xl) : 2;
    const s1 = g ? solve(I, 2, 0, xl) : 2;
    const d = new P().M(pt(O, s0)).C(along(O, s0, so)).L(pt(I, si)).C(along(I, si, s1)).Z().d;
    return { paths: [new P().rect(0, -X, W, 0).d, d], w: xc, lsb: "straight", rsb: "open" };
  };
  L.e = () => {
    const cx = Rx;
    const O = outerEl(cx, Rx);
    const I = innerEl(cx, Rx);
    const ybt = bar.y - bar.t / 2;
    const ybb = bar.y + bar.t / 2;
    const sA = solve(O, 0, 1, aperture);
    const sB = solve(O, 0, 1, ybb);
    const sC = solve(I, 1, 1, ybb);
    const sD = solve(I, 0, 1, aperture);
    const sF = solve(I, 2, 1, ybt);
    const sE = solve(I, 3, 1, ybt);
    const p = new P()
      .M(pt(O, sA))
      .C(along(O, sA, 4 + sB))
      .L(pt(I, sC))
      .C(along(I, sC, sD))
      .Z()
      .M(pt(I, sF))
      .C(along(I, sF, sE))
      .Z();
    return { paths: [p.d], w: 2 * Rx, lsb: "round", rsb: "round" };
  };
  return { L, X, W, asc, dsc };
};

// sidebearing table: gap between two letters from their facing side types
export const setWord = (letters, word, gaps) => {
  let x = 0;
  const out = [];
  let prev = null;
  for (const ch of word) {
    const g = letters.L[ch]();
    if (prev) x += gaps[`${prev.rsb}-${g.lsb}`] ?? 14;
    out.push({ ch, x, g });
    x += g.w;
    prev = g;
  }
  return { glyphs: out, width: x };
};

export const wordSvg = (set, { fill = "#0b0b0c", pad = 10, top = -150, bottom = 50 } = {}) => {
  const els = set.glyphs
    .flatMap(({ x, g }) => g.paths.map((d) => `<path transform="translate(${x} 0)" fill-rule="evenodd" d="${d}"/>`))
    .join("");
  const vb = `${-pad} ${top} ${set.width + 2 * pad} ${bottom - top}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><g fill="${fill}">${els}</g></svg>`;
};
