// Phemera mark: φ as a split ring. Left half solid, right half a hairline trace, vertical axis.
const f = (n) => {
  const v = Number(n.toFixed(2));
  return Object.is(v, -0) ? 0 : v;
};

export const markParts = (o = {}) => {
  const cx = o.cx ?? 50;
  const cy = o.cy ?? 50;
  const R = o.R ?? 31; // ring centreline radius
  const W = o.W ?? 11; // stroke
  const h = o.h ?? 1.4; // trace (hairline) width
  const g = o.g ?? 0; // gap between parts
  const sw = o.sw ?? W; // stem width
  const top = o.top ?? 6;
  const bot = o.bot ?? 94;
  const Ro = R + W / 2;
  const Ri = R - W / 2;
  const y = (r, x) => Math.sqrt(Math.max(0, r * r - (x - cx) ** 2));

  // solid half
  let solid;
  if (g === 0 && sw >= W) {
    solid = `M${cx} ${f(cy - Ro)}A${Ro} ${Ro} 0 0 0 ${cx} ${f(cy + Ro)}V${f(cy + Ri)}A${Ri} ${Ri} 0 0 1 ${cx} ${f(cy - Ri)}Z`;
  } else {
    const x0 = cx - sw / 2 - g;
    const yo = y(Ro, x0);
    const yi = y(Ri, x0);
    solid = `M${f(x0)} ${f(cy - yo)}A${Ro} ${Ro} 0 0 0 ${f(x0)} ${f(cy + yo)}L${f(x0)} ${f(cy + yi)}A${Ri} ${Ri} 0 0 1 ${f(x0)} ${f(cy - yi)}Z`;
  }
  // trace half: outer-aligned hairline annulus
  const To = Ro;
  const Ti = Ro - h;
  const x1 = cx + sw / 2 + g;
  const x1c = g === 0 ? cx : x1;
  const to = y(To, x1c);
  const ti = y(Ti, x1c);
  const trace = `M${f(x1c)} ${f(cy - to)}A${To} ${To} 0 0 1 ${f(x1c)} ${f(cy + to)}L${f(x1c)} ${f(cy + ti)}A${Ti} ${Ti} 0 0 0 ${f(x1c)} ${f(cy - ti)}Z`;
  const stem = `M${f(cx - sw / 2)} ${f(top)}H${f(cx + sw / 2)}V${f(bot)}H${f(cx - sw / 2)}Z`;
  return { solid, trace, stem, box: { x0: cx - Ro, x1: cx + Ro, y0: top, y1: bot } };
};

export const markSvg = (o = {}, { ink = "#0b0b0c", trace, bg, vb = "0 0 100 100", rx = 0 } = {}) => {
  const p = markParts(o);
  const bgEl = bg ? `<rect width="100" height="100" rx="${rx}" fill="${bg}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${bgEl}<path fill="${ink}" d="${p.solid}"/><path fill="${trace ?? ink}" d="${p.trace}"/><path fill="${ink}" d="${p.stem}"/></svg>`;
};
