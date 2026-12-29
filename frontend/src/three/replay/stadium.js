// האצטדיון: דשא, קווים, יציעים עם קהל, שלטים, זרקורים, שער ורשת.
// הטקסטורות והגאומטריות נבנות פעם אחת ונשמרות בין שידור לשידור.
import * as T from 'three';

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const texture = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
const kept = new Map();
const once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };

export const GW = 7.32, GH = 2.44, GD = 2.2;

const pitch = () => once('pitch', () => {
  const m = 28;
  return texture(74 * m, 64 * m, (g, w, h) => {
    const X = (x) => w / 2 + x * m, Z = (z) => 4 * m + z * m;
    for (let i = -1; i < 13; i++) { g.fillStyle = i % 2 ? '#2c6b2c' : '#357c35'; g.fillRect(0, Z(i * 5.25), w, 5.25 * m + 1); }
    for (let i = 0; i < 50000; i++) { g.fillStyle = rnd() < 0.5 ? '#00000012' : '#e8ffb010'; g.fillRect(rnd() * w, rnd() * h, 1.3, 3 + rnd() * 6); }
    for (let i = 0; i < 50; i++) { g.fillStyle = '#6b5a3016'; g.beginPath(); g.ellipse(X((rnd() - 0.5) * 16), Z(rnd() * 13), 20 + rnd() * 50, 8 + rnd() * 22, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#f4f7f2e0'; g.lineWidth = 0.12 * m;
    const box = (a, d) => g.strokeRect(X(-a), Z(0), a * 2 * m, d * m);
    box(34, 70); box(20.16, 16.5); box(9.16, 5.5);
    g.beginPath(); g.arc(X(0), Z(11), 0.13 * m, 0, 7); g.fillStyle = '#fff'; g.fill();
    const a = Math.acos(5.5 / 9.15);
    g.beginPath(); g.arc(X(0), Z(11), 9.15 * m, Math.PI / 2 - a, Math.PI / 2 + a); g.stroke();
    for (const s of [1, -1]) { g.beginPath(); g.arc(X(34 * s), Z(0), m, s > 0 ? Math.PI / 2 : 0, s > 0 ? Math.PI : Math.PI / 2); g.stroke(); }
    g.beginPath(); g.moveTo(X(-34), Z(52.5)); g.lineTo(X(34), Z(52.5)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(52.5), 9.15 * m, 0, 7); g.stroke();
  });
});

const blades = () => once('blades', () => {
  const t = texture(256, 256, (g, w, h) => {
    for (let i = 0; i < 2600; i++) {
      g.strokeStyle = ['#0b2b0c55', '#9fd06a30', '#1a4a1a50'][i % 3]; g.lineWidth = 1 + rnd();
      const x = rnd() * w, y = rnd() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 5 - 2.5, y - 5 - rnd() * 9); g.stroke();
    }
  });
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(60, 52);
  return t;
});

const FANS = 16;
// שתי שורות של אוהדים: הבית והחוץ
const fansTexture = (home, away) => texture(FANS * 64, 192, (g) => {
  [home, away].forEach((colors, r) => {
    for (let i = 0; i < FANS; i++) {
      const x = i * 64 + 32, y = r * 96, c = colors[i % colors.length], sk = ['#d8a27c', '#c78c62', '#a46f4b', '#e6b894'][i % 4], up = i % 4 === 1;
      g.fillStyle = c; g.beginPath(); g.ellipse(x, y + 66, 20, 26, 0, Math.PI, 0); g.rect(x - 20, y + 64, 40, 32); g.fill();
      const s = g.createLinearGradient(x - 20, 0, x + 20, 0); s.addColorStop(0, '#0000'); s.addColorStop(1, '#0005'); g.fillStyle = s; g.fillRect(x - 20, y + 42, 40, 54);
      if (up) {
        g.strokeStyle = c; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 17, y + 52); g.lineTo(x - 23, y + 20); g.moveTo(x + 17, y + 52); g.lineTo(x + 23, y + 20); g.stroke();
        g.fillStyle = sk; for (const q of [-23, 23]) { g.beginPath(); g.arc(x + q, y + 14, 5.5, 0, 7); g.fill(); }
      }
      g.fillStyle = sk; g.beginPath(); g.ellipse(x, y + 27, 10.5, 13, 0, 0, 7); g.fill();
      g.fillStyle = ['#2a1c14', '#15110f', '#5a3a22', '#777'][(i * 3 + r) % 4]; g.beginPath(); g.ellipse(x, y + 21, 11.2, 9.5, 0, Math.PI, 0); g.fill();
      if (i % 5 === 2) { g.fillStyle = colors[(i + 1) % colors.length]; g.fillRect(x - 14, y + 40, 28, 6); }
    }
  });
});

const VERT = `attribute vec3 o;attribute vec4 d;uniform float t,jh,ja;varying vec2 u;varying float b,z;
void main(){u=vec2((uv.x+d.x)/16.,(uv.y+d.y)*.5);b=d.w;vec3 p=position+o;p.y+=abs(sin(t*(5.+d.w*2.)+d.z))*.32*mix(ja,jh,d.y)+sin(t*1.7+d.z)*.02;vec4 v=modelViewMatrix*vec4(p,1.);z=-v.z;gl_Position=projectionMatrix*v;}`;
const FRAG = `uniform sampler2D m;uniform vec3 fc;varying vec2 u;varying float b,z;
void main(){vec4 c=texture2D(m,u);if(c.a<.5)discard;gl_FragColor=vec4(mix(c.rgb*b*.5,fc*.8,smoothstep(60.,230.,z)),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

const ballTexture = () => once('ball', () => texture(512, 256, (g, w, h) => {
  const ph = (1 + Math.sqrt(5)) / 2, N = [];
  for (const a of [-1, 1]) for (const b of [-ph, ph]) for (const v of [[0, a, b], [a, b, 0], [b, 0, a]]) { const l = Math.hypot(...v); N.push(v.map((q) => q / l)); }
  const id = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const th = (y / h) * Math.PI, p = (x / w) * Math.PI * 2, X = Math.sin(th) * Math.cos(p), Y = Math.cos(th), Z = Math.sin(th) * Math.sin(p);
    let d0 = -2, d1 = -2;
    for (const n of N) { const q = n[0] * X + n[1] * Y + n[2] * Z; if (q > d0) { d1 = d0; d0 = q; } else if (q > d1) d1 = q; }
    const c = d0 > 0.945 ? [22, 24, 32] : d0 - d1 < 0.016 ? [165, 168, 176] : [244, 245, 248];
    id.data.set([...c, 255], (y * w + x) * 4);
  }
  g.putImageData(id, 0, 0);
}));

const glow = () => once('glow', () => texture(128, 128, (g) => {
  const q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, '#fff'); q.addColorStop(0.15, '#fffbe6cc'); q.addColorStop(0.5, '#fff6c81c'); q.addColorStop(1, '#fff8d000');
  g.fillStyle = q; g.fillRect(0, 0, 128, 128);
}));

export function buildStadium(S, { home, away, wall, venue }) {
  seed = 7;
  S.background = new T.Color('#060b1a');
  S.fog = new T.Fog('#101a34', 60, 230);
  S.add(new T.HemisphereLight(0xcfdcff, 0x3a6a38, 1.15));
  for (const [x, z, i] of [[46, -20, 1.1], [40, 60, 0.7]]) { const f = new T.DirectionalLight(0xeaf1ff, i); f.position.set(x, 40, z); S.add(f); }
  const sun = new T.DirectionalLight(0xfffaf0, 3);
  S.add(sun, sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 5, far: 130 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.5;

  const flat = (w, h, mat, y, z) => { const p = new T.Mesh(new T.PlaneGeometry(w, h), mat); p.rotation.x = -Math.PI / 2; p.position.set(0, y, z); S.add(p); return p; };
  flat(74, 64, new T.MeshStandardMaterial({ map: pitch(), roughness: 0.95 }), 0, 28).receiveShadow = true;
  flat(74, 64, new T.MeshStandardMaterial({ map: blades(), transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0.004, 28).receiveShadow = true;
  flat(300, 300, new T.MeshStandardMaterial({ color: '#26324a', roughness: 1 }), -0.06, 0);

  const fanMap = fansTexture(home, away), fans = [];
  const stand = (n, rows, x0, z0, ry, awayFrom) => {
    const b = new T.PlaneGeometry(0.62, 0.93), g = new T.InstancedBufferGeometry();
    g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv);
    const o = new Float32Array(n * rows * 3), d = new Float32Array(n * rows * 4);
    let k = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      if (rnd() < 0.05) continue;
      const gap = r > 13 ? 2.2 : 0;
      o.set([(i - n / 2) * 0.6 + (r % 2) * 0.3 + rnd() * 0.12, 1.5 + r * 0.52 + gap, -r * 0.86 - gap * 0.4], k * 3);
      d.set([Math.floor(rnd() * FANS), i / n > awayFrom ? 0 : 1, rnd() * 6.28, 0.72 + rnd() * 0.35], k * 4);
      k++;
    }
    g.instanceCount = k;
    g.setAttribute('o', new T.InstancedBufferAttribute(o, 3)); g.setAttribute('d', new T.InstancedBufferAttribute(d, 4));
    const mat = new T.ShaderMaterial({ uniforms: { m: { value: fanMap }, t: { value: 0 }, jh: { value: 0 }, ja: { value: 0 }, fc: { value: S.fog.color } }, vertexShader: VERT, fragmentShader: FRAG });
    const crowd = new T.Mesh(g, mat); crowd.frustumCulled = false;
    const G = new T.Group(); G.add(crowd); fans.push(mat);
    const base = new T.MeshStandardMaterial({ color: '#1a2338', roughness: 1 });
    for (const [a, e, up] of [[0, 14, 0], [14, rows, 1]]) {
      const h = (e - a) * 0.52, dp = (e - a) * 0.86, s = new T.Mesh(new T.PlaneGeometry(n * 0.6 + 2, Math.hypot(h, dp)), base);
      s.rotation.x = -Math.atan2(dp, h);
      s.position.set(0, 0.62 + ((a + e) / 2) * 0.52 + (up ? 2.2 : 0), (-(a + e) / 2) * 0.86 - (up ? 0.9 : 0) - 0.35);
      G.add(s);
    }
    const w = new T.Mesh(new T.BoxGeometry(n * 0.6 + 2, 2.2, 0.4), new T.MeshStandardMaterial({ color: wall }));
    w.position.set(0, 1.1 + 14 * 0.52 + 0.35, -14 * 0.86 + 0.4); G.add(w);
    const roof = new T.Mesh(new T.BoxGeometry(n * 0.6 + 6, 0.8, rows * 0.6), new T.MeshStandardMaterial({ color: '#2a3553' }));
    roof.position.set(0, rows * 0.52 + 8.5, -rows * 0.72); roof.rotation.x = 0.08; G.add(roof);
    const lamp = new T.BoxGeometry(1.5, 0.12, 0.4), lit = new T.MeshBasicMaterial({ color: '#fffdf0' });
    for (let i = -n * 0.3 + 2; i < n * 0.3; i += 4) { const q = new T.Mesh(lamp, lit); q.position.set(i, rows * 0.52 + 7.9, -rows * 0.43); G.add(q); }
    G.position.set(x0, 0, z0); G.rotation.y = ry; S.add(G);
  };
  stand(120, 24, 0, -11, 0, 2);
  stand(100, 20, -44, 24, Math.PI / 2, 2);
  stand(100, 20, 44, 24, -Math.PI / 2, 0.72);

  const led = texture(2048, 64, (g, w, h) => {
    g.fillStyle = '#07122e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 42px Arial, sans-serif'; g.textAlign = 'center';
    // כל טקסט מקבל את הרוחב שלו. שם ארוך מופיע פעם אחת בסיבוב במקום פעמיים
    const long = venue && g.measureText(venue).width > 420;
    const words = !venue ? ['GAMBALL', 'GAMBALL', 'GAMBALL', 'GAMBALL'] : long ? ['GAMBALL', venue, 'GAMBALL'] : ['GAMBALL', venue, 'GAMBALL', venue];
    const items = words.flatMap((s) => [s, '⚽']), wide = items.map((s) => Math.min(1100, g.measureText(s).width));
    const gap = (w - wide.reduce((a, b) => a + b, 0)) / items.length;
    let x = gap / 2;
    items.forEach((s, i) => { g.fillText(s, x + wide[i] / 2, 47, wide[i]); x += wide[i] + gap; });
  });
  led.wrapS = T.RepeatWrapping; led.repeat.set(2.4, 1);
  const board = new T.MeshBasicMaterial({ map: led, color: '#c9d2ea' });
  for (const [w, x, z, r] of [[72, 0, -4.6, 0], [60, -38, 30, Math.PI / 2], [60, 38, 30, -Math.PI / 2]]) { const b = new T.Mesh(new T.PlaneGeometry(w, 0.95), board); b.position.set(x, 0.5, z); b.rotation.y = r; S.add(b); }

  for (const x of [-52, 52]) {
    const p = new T.Mesh(new T.CylinderGeometry(0.4, 0.7, 40), new T.MeshStandardMaterial({ color: '#7d88a6' })); p.position.set(x, 20, -24); S.add(p);
    const s = new T.Sprite(new T.SpriteMaterial({ map: glow(), blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.scale.set(30, 30, 1); s.position.set(x, 41, -23); S.add(s);
  }

  // השער והרשת
  const white = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0x222222 });
  const bar = (l, r = 0.06) => { const q = new T.Mesh(new T.CylinderGeometry(r, r, l, 16), white); q.castShadow = true; S.add(q); return q; };
  for (const x of [-GW / 2 - 0.06, GW / 2 + 0.06]) { bar(GH + 0.06).position.set(x, GH / 2, 0); bar(GH * 1.02, 0.025).position.set(x, GH / 2, -GD); }
  const top = bar(GW + 0.24); top.rotation.z = Math.PI / 2; top.position.set(0, GH + 0.06, 0);
  const thread = new T.LineBasicMaterial({ color: 0xf4f6ff, transparent: true, opacity: 0.42 });
  const net = (nx, ny, f) => {
    const v = [];
    for (let i = 0; i <= nx; i++) for (let j = 0; j < ny; j++) v.push(...f(i / nx, j / ny), ...f(i / nx, (j + 1) / ny));
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) v.push(...f(i / nx, j / ny), ...f((i + 1) / nx, j / ny));
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); S.add(new T.LineSegments(g, thread));
    return g;
  };
  const back = net(60, 20, (u, v) => [(u - 0.5) * GW, v * GH, -GD - Math.sin(v * Math.PI) * 0.12]), rest = Float32Array.from(back.attributes.position.array);
  net(60, 18, (u, v) => [(u - 0.5) * GW, GH - Math.sin(v * Math.PI) * 0.1, -v * GD]);
  for (const x of [-GW / 2, GW / 2]) net(18, 20, (u, v) => [x, v * GH, -u * GD]);

  const ball = new T.Mesh(new T.SphereGeometry(0.112, 36, 24), new T.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35 }));
  ball.castShadow = true; S.add(ball);

  return {
    ball, sun,
    // t: זמן, cheer: כמה הקהל קופץ, homeScored: מי שמח
    crowd(t, cheer, homeScored) { for (const f of fans) { f.uniforms.t.value = t; f.uniforms.jh.value = homeScored ? 0.08 + cheer : 0.05; f.uniforms.ja.value = homeScored ? 0.05 : 0.08 + cheer; } led.offset.x = t * 0.03; },
    // הרשת נמתחת סביב הנקודה שבה הכדור נכנס
    netAt(x, y, a) {
      let bulge = 0;
      if (a > 0) { const h = a - 0.16; bulge = (h < 0 ? Math.sin(Math.min(1, a / 0.16) * 1.57) : Math.exp(-h * 3.2) * Math.cos(h * 11)) * 0.62; }
      const p = back.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const d = (rest[i] - x) ** 2 + ((rest[i + 1] - Math.max(0.2, y)) * 0.8) ** 2;
        p[i + 2] = rest[i + 2] - Math.max(0, bulge) * Math.exp(-d / 0.35) * 0.85 - bulge * 0.16 * Math.exp(-d / 3) * (1 - (rest[i + 1] / GH) ** 2 * 0.6);
      }
      back.attributes.position.needsUpdate = true;
    }
  };
}
