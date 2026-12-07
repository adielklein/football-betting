// חולצה תלת-ממדית: גוף כגליל אליפטי רציף (פנים וגב), שרוולים כצינורות
// מלאים שמצטרים לכיוון השרוול, כתפיים שסוגרות את החלק העליון, צווארון
// לפי סוגו (עגול / V / פולו) ובטנה כהה מבפנים - כך שגם מהצד היא נראית כמו חולצה. הטקסטורה היא ציור החולצה עצמו (ה-SVG של TeamShirt), עם
// הסמל רק על הפנים. משמש את הסיבוב בלחיצה (ShirtSpinGL) ואת החולצות
// שמסובבים באצבע בחלון הנתונים (ShirtViewer3D).

import { loadImage } from './stage';

// אותה מערכת צירים כמו הציור השטוח (TeamShirt, viewBox="0 4 100 92"):
// הטקסטורה מכסה בדיוק את המלבן הזה, וכל נקודה במודל לוקחת ממנו את הצבע
// שמעליה. כך המודל והציור השטוח הם אותה חולצה - אותה גזרה, אותם פרטים
export const VB_W = 100;
export const VB_H = 92;
const Y0 = 4;
const A = 29;        // חצי רוחב הגוף (מבית השחי לבית השחי: 21 עד 79)
const B = 16.5;      // חצי עומק (חולצה שטוחה יותר מגליל: כ-0.57 מהרוחב)
const X0 = 50 - A;   // 21
const X1 = 50 + A;   // 79
const px = (x) => x - 50;               // ציור -> מודל
const py = (y) => Y0 + VB_H / 2 - y;
const tu = (x) => x / VB_W;             // ציור -> טקסטורה
const tv = (y) => 1 - (y - Y0) / VB_H;

// SVG שעל המסך -> שני קנבסים (פנים עם סמל, גב בלי)
const rasterize = async (svgEl, texW, texH) => {
  const clone = svgEl.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.style.display = ''; // הטקסטורה מוסתרת במסך (TeamShirt: LegacyShirtSvg)
  clone.setAttribute('width', String(texW));
  clone.setAttribute('height', String(texH));
  clone.querySelectorAll('.shirt-shine').forEach((n) => n.remove());
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  const img = await new Promise((resolve) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = url;
  });
  URL.revokeObjectURL(url);
  return img;
};

// SVG שעל המסך -> שני קנבסים (פנים עם סמל, גב בלי). אם לידו יש ציור גב
// משלו (svg[data-tex-back] - צווארון V או פולו נראה אחרת מאחור), הגב ממנו
export const shirtCanvases = async (svgEl, crestSrc, texW = 512) => {
  if (!svgEl) return null;
  const texH = Math.round(texW * VB_H / VB_W);
  const backEl = svgEl.parentNode && svgEl.parentNode.querySelector('svg[data-tex-back]');
  const [img, backImg] = await Promise.all([rasterize(svgEl, texW, texH), backEl ? rasterize(backEl, texW, texH) : null]);
  if (!img) return null;
  const crest = await loadImage(crestSrc);
  const make = (withCrest, src = img) => {
    const c = document.createElement('canvas');
    c.width = texW;
    c.height = texH;
    const ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0, texW, texH);
    if (withCrest && crest) {
      // כמו בציור השטוח: 65% מהרוחב, 35% מהגובה, ברוחב 0.2
      const s = texW * 0.2;
      ctx.drawImage(crest, texW * 0.65 - s / 2, texH * 0.35 - s / 2, s, s);
    }
    return c;
  };
  const front = make(true);
  // צבע הצווארון מהטקסטורה (data-collar), אחרת צבע הבד במרכז החזה, כהה יותר
  let collar = svgEl.getAttribute('data-collar');
  if (!collar) {
    try {
      const d = front.getContext('2d').getImageData(Math.round(texW * 0.5), Math.round(texH * (1 - tv(30))), 1, 1).data;
      const k = 0.82;
      collar = `rgb(${Math.round(d[0] * k)},${Math.round(d[1] * k)},${Math.round(d[2] * k)})`;
    } catch (e) { collar = '#888'; }
  }
  return { front, back: make(false, backImg || img), collar, neck: svgEl.getAttribute('data-neck') || 'crew' };
};

// חצי גליל אליפטי לכל גובה הטקסטורה. מה שמחוץ לגזרה שקוף בטקסטורה
// (alphaTest), ולכן קו הכתפיים והצוואר נחתכים בדיוק כמו בציור. בגב -
// הטקסטורה במראה
const torsoGeometry = (THREE, back) => {
  const nu = 40, nv = 2;
  const pos = [], uv = [];
  for (let j = 0; j <= nv; j++) {
    const y = Y0 + (j / nv) * VB_H;
    for (let i = 0; i <= nu; i++) {
      const t = -Math.PI / 2 + (i / nu) * Math.PI;
      const sx = Math.sin(t);
      pos.push(back ? -A * sx : A * sx, py(y), back ? -B * Math.cos(t) : B * Math.cos(t));
      uv.push(tu(50 + A * sx), tv(y));
    }
  }
  return toGeometry(THREE, pos, uv, gridIndex(nu, nv));
};

// עומק הגוף (חצי) בנקודה x של הציור
const zAt = (x) => B * Math.sqrt(Math.max(0, 1 - ((x - 50) / A) ** 2));

// מסדר את המשולשים כך שהנורמל פונה החוצה (out(i) = כיוון החוצה בקודקוד i)
const orient = (pos, idx, out) => {
  const v = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) {
    const a = v(idx[t]), b = v(idx[t + 1]), c = v(idx[t + 2]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const o = out(idx[t]);
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
  }
};

const gridIndex = (nu, nv) => {
  const idx = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return idx;
};

const toGeometry = (THREE, pos, uv, idx) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

// קו הכתף בציור (TeamShirt BODY): מהצוואר (33,10) לקצה הכתף (15,16)
const bez = (p0, p1, p2, p3, t) => {
  const m = 1 - t;
  return [
    m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0],
    m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1]
  ];
};
const SHOULDER_PTS = Array.from({ length: 41 }, (_, k) => bez([33, 10], [28, 10], [21, 12], [15, 16], k / 40));
const shoulderY = (x) => {
  const d = x <= 50 ? x : 100 - x;
  for (let k = 1; k < SHOULDER_PTS.length; k++) {
    const a = SHOULDER_PTS[k - 1], b = SHOULDER_PTS[k];
    if (d <= a[0] && d >= b[0]) return a[1] + ((b[1] - a[1]) * (a[0] - d)) / (a[0] - b[0]);
  }
  return 10;
};

// שרוול: חצי צינור (פנים או גב) מבית השחי ומקצה הכתף ועד פתח השרוול,
// כמו השרוול שבציור. הקו העליון מתעגל החוצה (כמו הכתף בציור) ובעומק יש
// לו נפח אליפטי שמצטמצם לכיוון הפתח
const SLEEVE = { ru: [24, 11.6], rl: [23.5, 36.5], cu: [4.4, 31.6], cl: [16.5, 40.6], dr: 8, dc: 5.4, bow: 2.8 };
const sleeveFrame = (left, s) => {
  const mx = (p) => (left ? p : [VB_W - p[0], p[1]]);
  const ru = mx(SLEEVE.ru), rl = mx(SLEEVE.rl), cu = mx(SLEEVE.cu), cl = mx(SLEEVE.cl);
  const pu = [ru[0] + (cu[0] - ru[0]) * s, ru[1] + (cu[1] - ru[1]) * s];
  const pl = [rl[0] + (cl[0] - rl[0]) * s, rl[1] + (cl[1] - rl[1]) * s];
  // הקו העליון בקשת החוצה (הכי רחוק באמצע)
  const dx = cu[0] - ru[0], dy = cu[1] - ru[1], len = Math.hypot(dx, dy);
  let nx = dy / len, ny = -dx / len;
  if ((pl[0] - pu[0]) * nx + (pl[1] - pu[1]) * ny > 0) { nx = -nx; ny = -ny; }
  const b = SLEEVE.bow * Math.sin(Math.PI * s);
  pu[0] += nx * b; pu[1] += ny * b;
  return { pu, pl, d: SLEEVE.dr + (SLEEVE.dc - SLEEVE.dr) * s };
};
const sleeveGeometry = (THREE, left, back) => {
  const ns = 10, nf = 18;
  const pos = [], uv = [], centers = [];
  for (let j = 0; j <= ns; j++) {
    const { pu, pl, d } = sleeveFrame(left, j / ns);
    const c = [(pu[0] + pl[0]) / 2, (pu[1] + pl[1]) / 2];
    const h = [(pu[0] - pl[0]) / 2, (pu[1] - pl[1]) / 2];
    for (let i = 0; i <= nf; i++) {
      const f = (i / nf) * Math.PI;
      const x = c[0] + h[0] * Math.cos(f), y = c[1] + h[1] * Math.cos(f);
      const z = (back ? -1 : 1) * d * Math.sin(f);
      pos.push(px(x), py(y), z);
      uv.push(tu(back ? VB_W - x : x), tv(y));
      centers.push([px(c[0]), py(c[1]), 0]);
    }
  }
  const idx = gridIndex(nf, ns);
  orient(pos, idx, (i) => [pos[i * 3] - centers[i][0], pos[i * 3 + 1] - centers[i][1], pos[i * 3 + 2]]);
  return toGeometry(THREE, pos, uv, idx);
};

// כתף: גג מעט מקושת שסוגר את הגוף לאורך קו הכתף, מהפנים לגב
const shoulderGeometry = (THREE, left) => {
  const xa = left ? X0 : 67, xb = left ? 33 : X1;
  const nx = 8, nz = 12;
  const pos = [], uv = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = xa + ((xb - xa) * i) / nx;
      const q = 1 - (2 * j) / nz;               // 1 מלפנים, -1 בגב
      const y = shoulderY(x) - 1.4 * (1 - q * q); // קשת קלה כלפי מעלה באמצע
      pos.push(px(x), py(y), zAt(x) * q);
      uv.push(tu(x), tv(shoulderY(x) + 3));
    }
  }
  const idx = gridIndex(nx, nz);
  orient(pos, idx, () => [0, 1, 0]);
  return toGeometry(THREE, pos, uv, idx);
};

// שוליים בפתח השרוול: טבעת דקה סביב הפתח
const cuffCurve = (THREE, left) => {
  const { pu, pl, d } = sleeveFrame(left, 1);
  const c = [(pu[0] + pl[0]) / 2, (pu[1] + pl[1]) / 2], h = [(pu[0] - pl[0]) / 2, (pu[1] - pl[1]) / 2];
  const pts = [];
  for (let k = 0; k < 28; k++) {
    const f = (k / 28) * Math.PI * 2;
    pts.push(new THREE.Vector3(px(c[0] + h[0] * Math.cos(f)), py(c[1] + h[1] * Math.cos(f)), d * Math.sin(f)));
  }
  return new THREE.CatmullRomCurve3(pts, true);
};

// קו הצוואר מלפנים לפי סוג הצווארון - אותו קו שחותך את הטקסטורה
// (TeamShirt: NECK_FRONT), ומאחור קו גבוה יותר (NECK_BACK)
export const NECK_LINES = {
  crew: [[37.2, 10.6], [41, 14.6], [45, 16.4], [50, 16.4]],
  v: [[37.4, 10.8], [41, 15], [45.5, 20.5], [50, 25]],
  polo: [[38.5, 10.4], [42, 13.6], [46, 15.4], [50, 15.4]]
};
const collarCurve = (THREE, neck) => {
  const [p0, p1, p2, p3] = NECK_LINES[neck] || NECK_LINES.crew;
  const pts = [];
  const lift = 0.9;
  const frontPt = ([x, y]) => new THREE.Vector3(px(x), py(y), zAt(x) + lift);
  // מלפנים: מהכתף השמאלית, דרך קו הצוואר, לימנית
  pts.push(frontPt([33, 10]));
  for (let k = 0; k <= 8; k++) pts.push(frontPt(bez(p0, p1, p2, p3, k / 8)));
  for (let k = 7; k >= 0; k--) { const [x, y] = bez(p0, p1, p2, p3, k / 8); pts.push(frontPt([100 - x, y])); }
  pts.push(frontPt([67, 10]));
  // מאחור: קשת גבוהה מהכתף הימנית לשמאלית
  for (let k = 0; k <= 12; k++) {
    const [x, y] = bez([67, 10], [62, 8.2], [56, 7.4], [50, 7.4], Math.min(1, k / 6));
    const [x2, y2] = k <= 6 ? [x, y] : bez([50, 7.4], [44, 7.4], [38, 8.2], [33, 10], (k - 6) / 6);
    pts.push(new THREE.Vector3(px(x2), py(y2), -(zAt(x2) + lift)));
  }
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
};

// תאורה שכוילה כך שפני החולצה בתלת-ממד בצבע של החולצה השטוחה
export const addShirtLights = (THREE, scene) => {
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(18, 30, 60);
  scene.add(key);
};

export const buildShirt = (THREE, tex) => {
  const disposers = [];
  const texture = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    disposers.push(() => t.dispose());
    return t;
  };
  const material = (map, opts = {}) => {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, roughness: 1, metalness: 0, ...opts });
    disposers.push(() => m.dispose());
    return m;
  };
  const frontTex = texture(tex.front);
  const backTex = texture(tex.back);
  const front = material(frontTex);
  const back = material(backTex);
  // הבטנה: אותו בד, כהה יותר, נראה רק מבפנים (דרך הצוואר, השרוולים והמכפלת)
  const frontIn = material(frontTex, { side: THREE.BackSide, color: 0x3a3a3a });
  const backIn = material(backTex, { side: THREE.BackSide, color: 0x3a3a3a });
  const group = new THREE.Group();
  const add = (geo, outer, inner) => {
    disposers.push(() => geo.dispose());
    group.add(new THREE.Mesh(geo, outer));
    if (inner) group.add(new THREE.Mesh(geo, inner));
  };
  add(torsoGeometry(THREE, false), front, frontIn);
  add(torsoGeometry(THREE, true), back, backIn);
  [true, false].forEach((left) => {
    add(sleeveGeometry(THREE, left, false), front, frontIn);
    add(sleeveGeometry(THREE, left, true), back, backIn);
    add(shoulderGeometry(THREE, left), front, frontIn);
  });
  const collarMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(tex.collar || '#888'), roughness: 0.9, metalness: 0 });
  disposers.push(() => collarMat.dispose());
  add(new THREE.TubeGeometry(collarCurve(THREE, tex.neck), 160, 1.1, 8, true), collarMat);
  add(new THREE.TubeGeometry(cuffCurve(THREE, true), 56, 0.75, 6, true), collarMat);
  add(new THREE.TubeGeometry(cuffCurve(THREE, false), 56, 0.75, 6, true), collarMat);
  return { group, dispose: () => disposers.forEach((d) => d()) };
};

// מצלמה שבה החולצה בגודל הציור השטוח: גובה התצוגה = VB_H * zoom יחידות
export const shirtCamera = (THREE, aspect, zoom = 1.6) => {
  const camera = new THREE.PerspectiveCamera(30, aspect, 1, 1000);
  camera.position.set(0, 3, VB_H * zoom / 2 / Math.tan((15 * Math.PI) / 180));
  camera.lookAt(0, 0, 0);
  return camera;
};
