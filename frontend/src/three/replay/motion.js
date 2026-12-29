// תנועה טהורה (בלי three): מסלול חלק, צעד שאורכו תואם למהירות, וערבוב תנוחות.
export const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const L = (a, b, k) => a + (b - a) * k;
export const sm = (t, a, b) => {
  const x = cl((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const AN = 0.085;
// w = [[t, x, z], ...]. מחזיר דגימה: [x, z, vx, vz, מהירות, שלב הצעד, תאוצה]
// plant: מתי רגל שמאל נוחתת; plantR: מתי רגל ימין
export const path = (w, t0, t1, plant = null, plantR = null) => {
  const n = w.length,
    mx = [],
    mz = [];
  for (let i = 0; i < n; i++) {
    const a = w[Math.max(0, i - 1)],
      b = w[Math.min(n - 1, i + 1)],
      d = b[0] - a[0] || 1;
    mx.push((b[1] - a[1]) / d);
    mz.push((b[2] - a[2]) / d);
  }
  const at = (t) => {
    if (t <= w[0][0]) return [w[0][1] + mx[0] * (t - w[0][0]), w[0][2] + mz[0] * (t - w[0][0])];
    if (t >= w[n - 1][0]) return [w[n - 1][1], w[n - 1][2]];
    let i = 0;
    while (t >= w[i + 1][0]) i++;
    const h = w[i + 1][0] - w[i][0],
      u = (t - w[i][0]) / h,
      u2 = u * u,
      u3 = u2 * u,
      a = 2 * u3 - 3 * u2 + 1,
      b = u3 - 2 * u2 + u,
      c = 3 * u2 - 2 * u3,
      d = u3 - u2;
    return [a * w[i][1] + b * h * mx[i] + c * w[i + 1][1] + d * h * mx[i + 1], a * w[i][2] + b * h * mz[i] + c * w[i + 1][2] + d * h * mz[i + 1]];
  };
  const dt = 0.02,
    N = Math.ceil((t1 - t0) / dt) + 1,
    o = [];
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const t = t0 + i * dt,
      a = at(t - 0.04),
      b = at(t + 0.04),
      p = at(t),
      vx = (b[0] - a[0]) / 0.08,
      vz = (b[1] - a[1]) / 0.08,
      v = Math.hypot(vx, vz);
    ph += v < 0.25 ? 0 : (v / cyc(v)) * dt;
    o.push([p[0], p[1], vx, vz, v, ph]);
  }
  // smooth heading and acceleration
  const S = (j, r) =>
    o.map((_, i) => {
      let s = 0,
        c = 0;
      for (let k = Math.max(0, i - r); k <= Math.min(N - 1, i + r); k++) {
        s += o[k][j];
        c++;
      }
      return s / c;
    });
  const sx = S(2, 6),
    sz = S(3, 6),
    sv = S(4, 5);
  o.forEach((q, i) => {
    q[2] = sx[i];
    q[3] = sz[i];
    q[4] = sv[i];
    q[6] = (sv[Math.min(N - 1, i + 5)] - sv[Math.max(0, i - 5)]) / 0.2;
  });
  const get = (t) => {
    const f = cl((t - t0) / dt, 0, N - 1.001),
      i = Math.floor(f),
      k = f - i;
    return o[i].map((v, j) => L(v, o[i + 1][j], k));
  };
  let off = 0;
  if (plant != null) off = -get(plant)[5];
  if (plantR != null) off = 0.5 - get(plantR)[5];
  return (t) => {
    const g = get(t);
    g[5] += off;
    return g;
  };
};
const cyc = (v) => (v < 1.2 ? L(0.55, 1.35, v / 1.2) : L(1.35, 3.25, cl((v - 1.2) / 5)));
const foot = (ph, v, side) => {
  const k = cl((v - 1.4) / 4.2),
    C = cyc(v),
    D = L(0.62, 0.29, k),
    s = C * D,
    f = L(0.48, 0.34, k),
    p = ((ph % 1) + 1) % 1;
  let z,
    y = AN,
    a = 0;
  if (p < D) {
    const u = p / D;
    z = s * (f - u);
    const o = sm(u, 0.5, 1);
    a = L(0.16, 0, sm(u, 0, 0.22)) - o * L(0.55, 0.85, k);
    y = AN + Math.sin(o * L(0.55, 0.85, k)) * 0.135;
  } else {
    const w = (p - D) / (1 - D),
      m = -C * (1 - D) * 0.75,
      z0 = -s * (1 - f),
      z1 = s * f,
      w2 = w * w,
      w3 = w2 * w;
    z = (2 * w3 - 3 * w2 + 1) * z0 + (w3 - 2 * w2 + w) * m + (3 * w2 - 2 * w3) * z1 + (w3 - w2) * m;
    const toe = L(0.55, 0.85, k);
    y = AN + Math.sin(toe) * 0.135 * (1 - sm(w, 0, 0.35)) + L(0.05, 0.5, k) * Math.pow(Math.sin(Math.PI * Math.pow(w, 0.72)), 1.5);
    a = w < 0.35 ? L(-toe, -L(0.5, 1.35, k), sm(w, 0, 0.35)) : L(-L(0.5, 1.35, k), 0.16, sm(w, 0.35, 0.92));
  }
  return { x: side * L(0.105, 0.05, k), y, z, p: a, w: side * L(0.18, 0.06, k) };
};
// st: the path sample. dir: angle of travel relative to where the body faces
export const gait = (st, dir = 0, t = 0, seed = 0) => {
  const v = st[4],
    ph = st[5],
    k = cl((v - 1.4) / 4.2),
    mv = sm(v, 0.15, 0.7),
    D = L(0.62, 0.29, k),
    c = Math.cos(ph * 2 * Math.PI),
    A = L(0.2, 0.95, k),
    ac = cl(st[6] / 7, -1, 1);
  const F = (p, s) => {
    const f = foot(p, v, s),
      x = f.z * Math.sin(dir),
      z = f.z * Math.cos(dir);
    const i = { x: s * 0.13 + Math.sin(t * 0.8 + seed) * 0.0, y: AN, z: s * 0.04, p: 0, w: s * 0.3 };
    const o = {};
    for (const n of ['y', 'p', 'w']) o[n] = L(i[n], f[n], mv);
    o.x = L(i.x, f.x * (1 + Math.abs(Math.sin(dir)) * 1.6) + x, mv);
    o.z = L(i.z, z, mv);
    return o;
  };
  const bob = -Math.cos(4 * Math.PI * (ph - D * 0.42));
  const idle = 1 - mv;
  const arm = (s) => {
    const w = s * c;
    return [L(0.12, 0.0, k) - w * A * (w > 0 ? 1.05 : 0.72), L(0.35, 1.55, k) - w * 0.28 * k, 0];
  };
  const l = arm(1),
    r = arm(-1);
  l[2] = 0.13 + 0.05 * k + idle * 0.06;
  r[2] = -l[2];
  l[3] = -0.25 * k;
  r[3] = 0.25 * k;
  return {
    y: L(0.915, 0.875, k) + bob * L(0.012, 0.032, k) - idle * 0.03 + Math.sin(t * 1.9 + seed) * 0.004 * idle,
    hy: -c * 0.17 * k * Math.cos(dir),
    hz: Math.sin(ph * 2 * Math.PI + 0.6) * 0.05 * k,
    hx: L(0.02, 0.12, k) + ac * 0.1,
    sx: L(0.05, 0.12, k) + ac * 0.12 + idle * 0.06,
    sy: c * 0.34 * k + c * 0.06 * mv,
    sz: -Math.sin(ph * 2 * Math.PI + 0.6) * 0.05 * k,
    nx: -L(0.06, 0.2, k) - ac * 0.15,
    ny: 0,
    l,
    r,
    F: [F(ph, 1), F(ph + 0.5, -1)],
  };
};
export const mixQ = (a, b, k) => {
  if (k <= 0) return a;
  if (k >= 1) return { ...a, ...b };
  const o = {};
  for (const n of ['y', 'hx', 'hy', 'hz', 'sx', 'sy', 'sz', 'nx', 'ny', 'nz', 'px']) o[n] = L(a[n] ?? (n === 'y' ? 0.93 : 0), b[n] ?? (n === 'y' ? 0.93 : 0), k);
  for (const n of ['L', 'R', 'l', 'r'])
    if (a[n] && b[n]) o[n] = [0, 1, 2, 3].map((i) => L(a[n][i] || 0, b[n][i] || 0, k));
    else o[n] = a[n] || b[n];
  o.F = a.F;
  return o;
};
// שכבה מעל תנוחה: משנה רק את מה שמופיע ב-b, והרגליים והאגן ממשיכים כרגיל
export const layer = (a, b, k) => {
  if (k <= 0) return a;
  const o = { ...a };
  for (const n of ['sx', 'sy', 'sz', 'nx', 'l', 'r']) if (b[n] != null) o[n] = Array.isArray(b[n]) ? [0, 1, 2, 3].map((i) => L(a[n]?.[i] || 0, b[n][i] || 0, Math.min(1, k))) : L(a[n] || 0, b[n], Math.min(1, k));
  return o;
};
export const keys = (ks, t) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return mixQ(ks[i - 1][1], ks[i][1], sm(t, ks[i - 1][0], ks[i][0]));
  return ks[ks.length - 1][1];
};
export const track = (ks, t) => {
  const n = ks.length;
  if (t <= ks[0][0]) return ks[0].slice(1);
  if (t >= ks[n - 1][0]) return ks[n - 1].slice(1);
  let i = 0;
  while (t >= ks[i + 1][0]) i++;
  const a = ks[i],
    b = ks[i + 1],
    p = ks[i - 1] || a,
    q = ks[i + 2] || b,
    h = b[0] - a[0],
    u = (t - a[0]) / h,
    u2 = u * u,
    u3 = u2 * u;
  return a.slice(1).map((_, j) => {
    const m0 = ((b[j + 1] - p[j + 1]) / (b[0] - p[0] || 1)) * h,
      m1 = ((q[j + 1] - a[j + 1]) / (q[0] - a[0] || 1)) * h;
    return (2 * u3 - 3 * u2 + 1) * a[j + 1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[j + 1] + (u3 - u2) * m1;
  });
};

// תמונת ראי: רגל שמאל במקום ימין. תנוחה בלבד, בלי הרגליים (F)
export const mirror = (q) => {
  const o = { ...q };
  for (const n of ['hy', 'hz', 'sy', 'sz', 'ny', 'nz']) if (q[n]) o[n] = -q[n];
  const f = (a) => a && [a[0], a[1], -(a[2] || 0), -(a[3] || 0)];
  if (q.l || q.r) {
    o.l = f(q.r);
    o.r = f(q.l);
  }
  if (q.L || q.R) {
    o.L = f(q.R);
    o.R = f(q.L);
  }
  return o;
};
