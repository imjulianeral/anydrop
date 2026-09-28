// Exact-curve geometry for the Phemera lettering: ellipses as four cubics, split by de Casteljau.
export const f = (n) => {
  const v = Number(n.toFixed(2));
  return Object.is(v, -0) ? 0 : v;
};

// Ellipse (squircle-able) quadrants, clockwise in y-down space starting at east.
// k = handle factor (0.5523 circle; larger = squarer)
export const ellipse = (cx, cy, rx, ry, k = 0.5523) => {
  const E = [cx + rx, cy], S = [cx, cy + ry], W = [cx - rx, cy], N = [cx, cy - ry];
  return [
    [E, [cx + rx, cy + ry * k], [cx + rx * k, cy + ry], S],
    [S, [cx - rx * k, cy + ry], [cx - rx, cy + ry * k], W],
    [W, [cx - rx, cy - ry * k], [cx - rx * k, cy - ry], N],
    [N, [cx + rx * k, cy - ry], [cx + rx, cy - ry * k], E],
  ];
};

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const split = (c, t) => {
  const [p0, p1, p2, p3] = c;
  const a = lerp(p0, p1, t), b = lerp(p1, p2, t), d = lerp(p2, p3, t);
  const e = lerp(a, b, t), g = lerp(b, d, t);
  const m = lerp(e, g, t);
  return [[p0, a, e, m], [m, g, d, p3]];
};
export const at = (c, t) => split(c, t)[0][3];
const rev = (c) => [c[3], c[2], c[1], c[0]];

// sub-curve of cubic between t0<t1
const sub = (c, t0, t1) => {
  if (t0 === 0 && t1 === 1) return c;
  const right = split(c, t0)[1];
  const tt = (t1 - t0) / (1 - t0);
  return split(right, tt)[0];
};

// Solve for t in quadrant q where coordinate axis (0=x,1=y) equals v (monotone within a quadrant).
export const solve = (el, q, axis, v) => {
  const c = el[q];
  let lo = 0, hi = 1;
  const f0 = at(c, 0)[axis] - v;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const fm = at(c, mid)[axis] - v;
    if (Math.sign(fm) === Math.sign(f0)) lo = mid;
    else hi = mid;
  }
  return q + (lo + hi) / 2;
};

// Curves along ellipse from s0 to s1 (s in [0,4)), clockwise if s1 > s0 else counter-clockwise.
export const along = (el, s0, s1) => {
  const out = [];
  if (s1 >= s0) {
    let s = s0;
    while (s < s1 - 1e-9) {
      const q = Math.floor(s + 1e-9) % 4;
      const qs = Math.floor(s + 1e-9);
      const end = Math.min(s1, qs + 1);
      out.push(sub(el[q], s - qs, end - qs));
      s = end;
    }
  } else {
    let s = s0;
    while (s > s1 + 1e-9) {
      const qs = Math.ceil(s - 1e-9) - 1;
      const q = ((qs % 4) + 4) % 4;
      const start = Math.max(s1, qs);
      out.push(rev(sub(el[q], start - qs, s - qs)));
      s = start;
    }
  }
  return out;
};

export const pt = (el, s) => {
  const q = Math.floor(s) % 4;
  return at(el[q], s - Math.floor(s));
};

// Path builder
export class P {
  constructor() {
    this.d = "";
  }
  M([x, y]) {
    this.d += `M${f(x)} ${f(y)}`;
    return this;
  }
  L([x, y]) {
    this.d += `L${f(x)} ${f(y)}`;
    return this;
  }
  C(curves) {
    for (const c of curves) this.d += `C${f(c[1][0])} ${f(c[1][1])} ${f(c[2][0])} ${f(c[2][1])} ${f(c[3][0])} ${f(c[3][1])}`;
    return this;
  }
  Z() {
    this.d += "Z";
    return this;
  }
  rect(x0, y0, x1, y1) {
    return this.M([x0, y0]).L([x1, y0]).L([x1, y1]).L([x0, y1]).Z();
  }
  full(el, ccw = false) {
    this.M(pt(el, 0));
    return this.C(ccw ? along(el, 4, 0) : along(el, 0, 4)).Z();
  }
}
