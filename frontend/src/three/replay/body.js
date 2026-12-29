// שחקן: גוף אחד רציף על שלד, תנוחות, ומחזור ריצה שבו כל רגל ננעצת בדשא.
// הפנים כלליים בכוונה - אין ניסיון להידמות לשחקן האמיתי.
import * as T from 'three';
import { path, gait, track, mixQ, keys, cl, L, sm } from './motion.js';
export { path, gait, track, mixQ, keys };

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  TH = 0.43,
  SH = 0.4,
  AN = 0.085;
// ── one continuous body: every part is lofted in the bind pose and skinned to the skeleton
// bones: 0 hips 1 spine 2 chest 3 head | 4 thighL 5 shinL 6 footL | 7 thighR 8 shinR 9 footR | 10 armL 11 foreL 12 handL | 13 armR 14 foreR 15 handR
const JP = [
  [-1, 0, 0.93, 0],
  [0, 0, 0.1, 0],
  [1, 0, 0.2, 0],
  [2, 0, 0.33, 0],
  [0, 0.092, -0.05, 0],
  [4, 0, -TH, 0],
  [5, 0, -SH, 0],
  [0, -0.092, -0.05, 0],
  [7, 0, -TH, 0],
  [8, 0, -SH, 0],
  [2, 0.19, 0.2, 0],
  [10, 0, -0.29, 0],
  [11, 0, -0.255, 0],
  [2, -0.19, 0.2, 0],
  [13, 0, -0.29, 0],
  [14, 0, -0.255, 0],
];
const loft = (rings, cx, cz, w, uvf, seg = 20) => {
  const p = [],
    u = [],
    ix = [],
    si = [],
    sw = [];
  rings.forEach(([y, rx, rz = rx, oz = 0, ox = 0, e = 1], j) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2,
        s = Math.sin(a),
        c = Math.cos(a),
        q = Math.pow(Math.abs(s), e) * Math.sign(s),
        r = Math.pow(Math.abs(c), e) * Math.sign(c);
      const x = cx + ox + q * rx,
        z = cz + oz + r * rz;
      p.push(x, y, z);
      u.push(...uvf(i / seg, y));
      const b = w(y, x);
      for (let k = 0; k < 4; k++) {
        si.push(b[k] ? b[k][0] : 0);
        sw.push(b[k] ? b[k][1] : 0);
      }
    }
  });
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i,
        b = a + seg + 1;
      ix.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return { p, u, ix, si, sw };
};
const ball = (cx, cy, cz, rx, ry, rz, bone, f = null, sw0 = 18, sh0 = 14) => {
  const g = new T.SphereGeometry(1, sw0, sh0),
    p = [],
    u = [],
    a = g.attributes.position;
  const si = [],
    sw = [];
  for (let i = 0; i < a.count; i++) {
    let v = V().fromBufferAttribute(a, i);
    if (f) f(v);
    p.push(cx + v.x * rx, cy + v.y * ry, cz + v.z * rz);
    u.push(0.02, 0.9);
    si.push(bone, 0, 0, 0);
    sw.push(1, 0, 0, 0);
  }
  return { p, u, ix: [...g.index.array], si, sw };
};
const merge = (parts) => {
  const o = { p: [], u: [], ix: [], si: [], sw: [] };
  for (const q of parts) {
    const n = o.p.length / 3;
    for (const k of ['p', 'u', 'si', 'sw']) for (const v of q[k]) o[k].push(v);
    for (const i of q.ix) o.ix.push(i + n);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(o.p, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(o.u, 2));
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(o.si, 4));
  g.setAttribute('skinWeight', new T.Float32BufferAttribute(o.sw, 4));
  g.setIndex(o.ix);
  g.computeVertexNormals();
  // weld normals on the loft seams
  const pa = g.attributes.position,
    na = g.attributes.normal,
    m = new Map();
  for (let i = 0; i < pa.count; i++) {
    const k = [pa.getX(i), pa.getY(i), pa.getZ(i)].map((v) => Math.round(v * 2e3)).join();
    (m.get(k) || m.set(k, []).get(k)).push(i);
  }
  for (const l of m.values())
    if (l.length > 1) {
      const v = V();
      for (const i of l) v.add(V().fromBufferAttribute(na, i));
      v.normalize();
      for (const i of l) na.setXYZ(i, v.x, v.y, v.z);
    }
  return g;
};
const mixB = (a, b, k) => [
  [a, 1 - k],
  [b, k],
];
const plain = () => [0.02, 0.9];
const legW = (t, s, f) => (y) =>
  y > 0.7
    ? [
        [0, sm(y, 0.74, 0.92) * 0.75],
        [t, 1 - sm(y, 0.74, 0.92) * 0.75],
      ]
    : y > 0.3
      ? mixB(s, t, sm(y, 0.38, 0.52))
      : y > 0.05
        ? mixB(f, s, sm(y, 0.055, 0.12))
        : [[f, 1]];
const armW = (a, b, h) => (y) =>
  y > 1.24
    ? [
        [2, sm(y, 1.3, 1.46) * 0.7],
        [a, 1 - sm(y, 1.3, 1.46) * 0.7],
      ]
    : y > 1
      ? mixB(b, a, sm(y, 1.08, 1.2))
      : mixB(h, b, sm(y, 0.86, 0.92));
const torW = (y) => (y < 1.08 ? mixB(0, 1, sm(y, 0.94, 1.08)) : mixB(1, 2, sm(y, 1.1, 1.28)));
const G = (() => {
  const tor = [
    [0.865, 0.188, 0.146],
    [0.9, 0.187, 0.144],
    [0.96, 0.18, 0.134],
    [1.02, 0.167, 0.12],
    [1.1, 0.158, 0.11],
    [1.2, 0.17, 0.118],
    [1.3, 0.188, 0.126],
    [1.38, 0.2, 0.125],
    [1.44, 0.196, 0.114],
    [1.485, 0.168, 0.1],
    [1.515, 0.125, 0.086],
    [1.545, 0.084, 0.076],
    [1.556, 0.07, 0.07],
  ].map((r) => [...r, 0, 0, 0.86]);
  const uvT = (i, y) => [0.0625 + i * 0.9375, (y - 0.865) / 0.69];
  const shirt = [loft(tor, 0, 0, torW, uvT, 34)],
    skin = [],
    shorts = [],
    socks = [],
    boots = [],
    gloves = [];
  shorts.push(
    loft(
      [
        [0.84, 0.14, 0.112, -0.004],
        [0.9, 0.16, 0.12, -0.004],
        [0.96, 0.156, 0.112],
        [1, 0.15, 0.104],
      ],
      0,
      0,
      (y) => [[0, 1]],
      plain,
      26,
    ),
  );
  for (const d of [1, -1]) {
    const x = 0.092 * d,
      o = d > 0 ? 4 : 7,
      lw = legW(o, o + 1, o + 2);
    shorts.push(
      loft(
        [
          [0.585, 0.098, 0.108, 0.004],
          [0.6, 0.1, 0.11, 0.004],
          [0.7, 0.097, 0.108],
          [0.8, 0.093, 0.11, -0.006],
          [0.88, 0.088, 0.112, -0.01],
          [0.93, 0.07, 0.09, -0.006],
        ],
        x + 0.006 * d,
        0,
        lw,
        plain,
      ),
    );
    skin.push(
      loft(
        [
          [0.36, 0.046, 0.05, -0.006],
          [0.4, 0.047, 0.052, -0.006],
          [0.44, 0.049, 0.054, 0.004],
          [0.48, 0.053, 0.058, 0.01],
          [0.52, 0.055, 0.057, 0.004],
          [0.57, 0.064, 0.066],
          [0.64, 0.074, 0.078],
          [0.72, 0.08, 0.088, -0.004],
        ],
        x,
        0,
        lw,
        plain,
      ),
    );
    socks.push(
      loft(
        [
          [0.07, 0.036, 0.044, 0.002],
          [0.12, 0.035, 0.042],
          [0.2, 0.042, 0.05, -0.008],
          [0.29, 0.053, 0.063, -0.016],
          [0.35, 0.054, 0.06, -0.012],
          [0.415, 0.05, 0.054, -0.005],
          [0.425, 0.052, 0.056, -0.005],
        ],
        x,
        0,
        lw,
        (i, y) => [0.5, y > 0.37 && y < 0.41 ? 0.25 : 0.75],
      ),
    );
    boots.push(
      loft(
        [
          [0, 0.034, 0.118, 0.045, 0, 0.8],
          [0.012, 0.041, 0.127, 0.046, 0, 0.8],
          [0.035, 0.043, 0.126, 0.043, 0, 0.85],
          [0.06, 0.04, 0.108, 0.028],
          [0.085, 0.038, 0.08, 0.008],
          [0.115, 0.036, 0.046, -0.004],
        ],
        x,
        0,
        () => [[o + 2, 1]],
        (i, y) => [0.5, y < 0.014 ? 0.2 : 0.8],
        24,
      ),
    );
    const ax = 0.19 * d,
      b = d > 0 ? 10 : 13,
      aw = armW(b, b + 1, b + 2);
    shirt.push(
      loft(
        [
          [1.2, 0.066, 0.07],
          [1.215, 0.067, 0.071],
          [1.3, 0.064, 0.07],
          [1.38, 0.062, 0.072],
          [1.44, 0.056, 0.07, 0, -0.012 * d],
          [1.485, 0.036, 0.055, 0, -0.03 * d],
          [1.5, 0.01, 0.02, 0, -0.04 * d],
        ],
        ax + 0.018 * d,
        0,
        aw,
        (i, y) => [0.005 + Math.abs(i - 0.5) * 0.09, y < 1.222 ? 0.01 : 0.06 + (y - 1.22) * 3],
      ),
    );
    const arm = loft(
      [
        [0.87, 0.024, 0.019],
        [0.92, 0.026, 0.024],
        [1, 0.033, 0.034],
        [1.05, 0.041, 0.045],
        [1.1, 0.041, 0.043],
        [1.14, 0.039, 0.042],
        [1.2, 0.046, 0.052],
        [1.28, 0.049, 0.055],
      ],
      ax + 0.012 * d,
      0,
      aw,
      plain,
      16,
    );
    skin.push(arm);
    const hand = [
      ball(ax + 0.012 * d, 0.825, 0.006, 0.021, 0.05, 0.035, b + 2),
      ...[-0.024, -0.008, 0.008, 0.024].flatMap((z, i) => [
        ball(ax + 0.009 * d, 0.782 - (i === 1 || i === 2 ? 0.006 : 0), 0.008 + z, 0.0088, 0.026, 0.0085, b + 2, null, 8, 6),
        ball(ax - 0.004 * d, 0.752 - (i === 1 || i === 2 ? 0.008 : 0), 0.009 + z * 0.92, 0.008, 0.021, 0.0078, b + 2, (v) => { v.x += v.y * 0.9 * d; }, 8, 6),
      ]),
      ball(ax - 0.006 * d, 0.822, 0.042, 0.01, 0.031, 0.0105, b + 2, (v) => { v.z -= v.y * 0.5; }, 8, 6),
    ];
    skin.push(...hand);
    gloves.push(
      loft(
        [
          [0.86, 0.035, 0.036],
          [0.93, 0.037, 0.038],
        ],
        ax + 0.012 * d,
        0,
        () => [[b + 1, 1]],
        plain,
        14,
      ),
      ball(ax + 0.006 * d, 0.795, 0.01, 0.038, 0.09, 0.06, b + 2),
      ball(ax - 0.012 * d, 0.83, 0.05, 0.02, 0.04, 0.024, b + 2),
    );
  }
  skin.push(
    loft(
      [
        [1.47, 0.08, 0.07, -0.008],
        [1.53, 0.068, 0.066, -0.006],
        [1.57, 0.06, 0.063, 0],
        [1.62, 0.06, 0.066, 0.006],
      ],
      0,
      0,
      (y) => mixB(2, 3, sm(y, 1.52, 1.6)),
      plain,
      20,
    ),
  );
  skin.push(
    ball(0, 1.69, 0.014, 0.082, 0.118, 0.102, 3, (v) => {
      if (v.y < 0) {
        v.x *= 1 + v.y * 0.32;
        v.z *= 1 + v.y * 0.1;
      }
      if (v.z > 0.55 && v.y < 0.1 && v.y > -0.75) v.z *= 0.97;
    }),
  );
  skin.push(ball(0, 1.677, 0.108, 0.012, 0.02, 0.017, 3));
  for (const d of [1, -1]) skin.push(ball(0.083 * d, 1.683, 0.004, 0.011, 0.027, 0.018, 3));
  // שיער קצר: קו שיער גבוה במצח, יורד ברקות ובעורף, נעלם בהדרגה לתוך העור
  const hair = (l, rough) =>
    merge([
      ball(0, 1.69, 0.01, 0.082, 0.118, 0.102, 3, (v) => {
        const line = v.z > 0.25 ? 0.3 + (v.z - 0.25) * 0.42 : v.z > -0.2 ? -0.02 + (v.z + 0.2) * 0.71 : -0.02 + (v.z + 0.2) * 0.42;
        const h = sm(v.y, line - 0.02, line + 0.4);
        const n = Math.sin(v.x * 23 + v.z * 9) * Math.sin(v.z * 27 - v.x * 5) * Math.sin(v.y * 19 + 1);
        const g = v.y < line ? 0.8 : 1.012 + h * (0.1 * l + n * rough);
        if (v.y < 0) {
          // אותה צורה כמו הלסת, אחרת השיער בולט החוצה מהפנים
          v.x *= 1 + v.y * 0.32;
          v.z *= 1 + v.y * 0.1;
        }
        v.multiplyScalar(g);
      }, 40, 30),
    ]);
  const face = merge([...[1, -1].flatMap((d) => [ball(0.031 * d, 1.7, 0.1035, 0.0115, 0.0062, 0.006, 3)])]);
  const iris = merge([1, -1].map((d) => ball(0.031 * d, 1.7, 0.1085, 0.0056, 0.006, 0.003, 3))),
    brow = merge([...[1, -1].map((d) => ball(0.032 * d, 1.719, 0.104, 0.016, 0.0032, 0.006, 3)), ball(0, 1.633, 0.1, 0.02, 0.004, 0.006, 3)]);
  return {
    shirt: merge(shirt),
    skin: merge(skin),
    shorts: merge(shorts),
    socks: merge(socks),
    boots: merge(boots),
    gloves: merge(gloves),
    hair: [hair(0.7, 0.03), hair(1.5, 0.06), hair(0.35, 0.015)],
    face,
    iris,
    brow,
  };
})();
const cv = (w, h, f, srgb = true) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  f(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
// cloth folds, shared by all the shirts
const FOLD = cv(
  256,
  256,
  (g, w, h) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, w, h);
    let s = 5;
    const r = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    g.filter = 'blur(3px)';
    for (let i = 0; i < 70; i++) {
      const x = r() * w,
        y = r() * h,
        l = 20 + r() * 60;
      g.strokeStyle = i % 2 ? '#ffffff50' : '#00000050';
      g.lineWidth = 3 + r() * 7;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + r() * 20 - 10, y + l / 2, x + r() * 46 - 23, y + l);
      g.stroke();
    }
  },
  false,
);
// החולצה לפי המבנה ב-data/kits.js (פסים, חצאים...). 64 הפיקסלים הראשונים - השרוולים
const shirtTex = (k, no, name) =>
  cv(512, 256, (g) => {
    g.scale(0.5, 0.5);
    const X0 = 64,
      W = 960,
      back = X0 + W / 2;
    g.fillStyle = k.shirt;
    g.fillRect(0, 0, 1024, 512);
    if (k.alt) {
      g.fillStyle = k.alt;
      const n = W / 16;
      if (k.pattern === 'stripes') for (let i = 0; i < 8; i++) g.fillRect(X0 + i * 2 * n + n / 2, 0, n, 512);
      else if (k.pattern === 'hoops') for (let i = 0; i < 4; i++) g.fillRect(X0, i * 128 + 32, W, 64);
      else if (k.pattern === 'halves') g.fillRect(X0, 0, W / 2, 512);
      else if (k.pattern === 'checks')
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 8; j++) {
            if ((i + j) % 2) g.fillRect(X0 + i * n, j * 64, n, 64);
          }
      else if (k.pattern === 'band') g.fillRect(X0, 150, W, 110);
      else if (k.pattern === 'centerband') for (const x of [X0 - 60, X0 + W - 60, back - 60]) g.fillRect(Math.max(X0, x), 0, 120, 512);
      else if (k.pattern === 'sash')
        for (const x of [X0 - 130, X0 + W - 130, back - 130]) {
          g.save();
          g.beginPath();
          g.rect(X0, 0, W, 512);
          g.clip();
          g.beginPath();
          g.moveTo(x, 90);
          g.lineTo(x + 80, 90);
          g.lineTo(x + 300, 512);
          g.lineTo(x + 200, 512);
          g.fill();
          g.restore();
        }
    }
    g.fillStyle = k.sleeves || k.shirt;
    g.fillRect(0, 0, X0, 512);
    const sh = g.createLinearGradient(0, 0, 0, 512);
    sh.addColorStop(0, '#ffffff14');
    sh.addColorStop(1, '#00000026');
    g.fillStyle = sh;
    g.fillRect(0, 0, 1024, 512);
    g.fillStyle = k.trim;
    g.fillRect(X0, 0, W, 22);
    g.fillRect(X0, 500, W, 12);
    g.fillRect(0, 500, X0, 12);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.strokeStyle = k.edge;
    const put = (s, x, y, f, w) => {
      if (!s) return;
      g.font = f;
      if (k.alt) {
        g.lineWidth = w;
        g.strokeText(s, x, y);
      }
      g.fillStyle = k.num;
      g.fillText(s, x, y);
    };
    g.save();
    g.translate(back, 360);
    g.scale(0.8, 1);
    put(String(no || ''), 0, 0, '900 215px Arial, sans-serif', 26);
    g.restore();
    put(name, back, 158, `800 ${name && name.length > 9 ? 36 : 46}px Arial, sans-serif`, 10);
    put(String(no || ''), 964, 190, '900 66px Arial, sans-serif', 12);
  });
const M = (c, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.75, ...o });
const SK = M('#bd8a66', { roughness: 0.55 }),
  WH = M('#f3f1ec', { roughness: 0.3 }),
  IR = M('#2a1c14', { roughness: 0.2 }),
  BR = M('#3a2519');
const HR = ['#17120f', '#2a1c14', '#0f0d0c'].map((c) => M(c, { roughness: 0.95 }));
const q0 = new T.Quaternion(),
  m4 = new T.Matrix4(),
  X = V(),
  Y = V(),
  Z = V(),
  a1 = V(),
  a2 = V(),
  a3 = V(),
  a4 = V();
const basis = (down, fwd, out) => {
  Y.copy(down).negate().normalize();
  X.crossVectors(Y, fwd).normalize();
  Z.crossVectors(X, Y);
  return out.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
};
export class Player {
  constructor(k, no, name) {
    this.k = k;
    const r = (this.root = new T.Group()),
      b = (this.b = JP.map(() => new T.Bone()));
    JP.forEach(([p, x, y, z], i) => {
      b[i].position.set(x, y, z);
      (p < 0 ? r : b[p]).add(b[i]);
    });
    r.updateMatrixWorld(true);
    const sk = new T.Skeleton(b);
    const c =
      k.mats ||
      (k.mats = {
        shorts: M(k.shorts, { bumpMap: FOLD, bumpScale: 1.2 }),
        socks: new T.MeshStandardMaterial({
          roughness: 0.85,
          map: cv(8, 8, (g) => {
            g.fillStyle = k.socks;
            g.fillRect(0, 0, 8, 8);
            g.fillStyle = k.trim;
            g.fillRect(0, 4, 8, 4);
          }),
        }),
        boots: new T.MeshStandardMaterial({
          roughness: 0.35,
          map: cv(8, 8, (g) => {
            g.fillStyle = k.boots || '#f4f4f4';
            g.fillRect(0, 0, 8, 8);
            g.fillStyle = '#111';
            g.fillRect(0, 5, 8, 3);
          }),
        }),
        gl: M('#f2f4f7'),
      });
    const add = (g, m) => {
      const o = new T.SkinnedMesh(g, m);
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      r.add(o);
      o.updateMatrixWorld(true);
      o.bind(sk, o.matrixWorld);
      return o;
    };
    add(G.shirt, new T.MeshStandardMaterial({ map: shirtTex(k, no, name), roughness: 0.7, bumpMap: FOLD, bumpScale: 1.6 }));
    add(G.skin, k.gk ? SK : SK);
    add(G.shorts, c.shorts);
    add(G.socks, c.socks);
    add(G.boots, c.boots);
    const n = (+no || 0) % 3;
    add(G.hair[n], HR[n]);
    for (const [g, m] of [
      [G.face, WH],
      [G.iris, IR],
      [G.brow, BR],
    ])
      add(g, m).castShadow = false;
    if (k.gk) add(G.gloves, c.gl);
  }
  // upper body + (for the keeper) forward-kinematics legs. flex forward is positive
  set(q) {
    const b = this.b;
    b[0].position.set(q.px || 0, q.y ?? 0.93, 0);
    b[0].rotation.set(q.hx || 0, q.hy || 0, q.hz || 0);
    b[1].rotation.set((q.sx || 0) * 0.45, (q.sy || 0) * 0.4, (q.sz || 0) * 0.5);
    b[2].rotation.set((q.sx || 0) * 0.55, (q.sy || 0) * 0.6, (q.sz || 0) * 0.5);
    b[3].rotation.set(q.nx || 0, q.ny || 0, q.nz || 0);
    for (const [i, a] of [
      [10, q.l],
      [13, q.r],
    ]) {
      b[i].rotation.set(-a[0], a[3] || 0, a[2]);
      b[i + 1].rotation.set(-a[1], 0, 0);
      b[i + 2].rotation.set(-0.12, 0, 0);
    }
    if (q.L)
      for (const [i, a] of [
        [4, q.L],
        [7, q.R],
      ]) {
        b[i].rotation.set(-a[0], 0, a[3] || 0);
        b[i + 1].rotation.set(a[1], 0, 0);
        b[i + 2].rotation.set(a[2] || 0, 0, 0);
      }
  }
  // legs by inverse kinematics: f = {x,y,z (ankle, body space), p pitch, w yaw}
  legs(fl, fr) {
    const b = this.b,
      h = b[0];
    h.updateMatrix();
    for (const [i, f] of [
      [4, fl],
      [7, fr],
    ]) {
      const H = a1.copy(b[i].position).applyMatrix4(h.matrix),
        D = a2.set(f.x, f.y, f.z).sub(H);
      let d = D.length();
      const mx = (TH + SH) * 0.995;
      if (d > mx) {
        D.multiplyScalar(mx / d);
        d = mx;
      }
      D.normalize();
      const w = (f.w || 0) * 0.6 + h.rotation.y * 0.5,
        pl = a3.set(Math.sin(w) + (i === 4 ? 0.1 : -0.1), 0, Math.cos(w));
      pl.addScaledVector(D, -pl.dot(D)).normalize();
      const ca = cl((TH * TH + d * d - SH * SH) / (2 * TH * d), -1, 1),
        sa = Math.sqrt(1 - ca * ca);
      const th = a4.copy(D).multiplyScalar(ca).addScaledVector(pl, sa);
      const kx = H.x + th.x * TH,
        ky = H.y + th.y * TH,
        kz = H.z + th.z * TH,
        ax = H.x + D.x * d,
        ay = H.y + D.y * d,
        az = H.z + D.z * d;
      const qt = basis(th, pl, new T.Quaternion()),
        sd = V(ax - kx, ay - ky, az - kz).normalize(),
        fw = pl.clone().addScaledVector(sd, -pl.dot(sd));
      const qs = basis(sd, fw, new T.Quaternion());
      const qf = new T.Quaternion().setFromEuler(new T.Euler(-(f.p || 0), f.w || 0, 0, 'YXZ'));
      b[i].quaternion.copy(q0.copy(h.quaternion).invert().multiply(qt));
      b[i + 1].quaternion.copy(qt.clone().invert().multiply(qs));
      b[i + 2].quaternion.copy(qs.clone().invert().multiply(qf));
    }
  }
}
