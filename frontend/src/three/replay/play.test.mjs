import test from 'node:test';
import assert from 'node:assert/strict';
import { planPlay, K0, HALF, T0, T1 } from './play.js';

const on = [];
for (const t of [1, 2]) [0, 25, 25, 25, 25, 50, 50, 75, 75, 100].forEach((line, i) => on.push([t, i + 1, line, (i * 33) % 101]));
const base = { id: '0-1', minute: "60'", team: 1, own: false, body: 'R', kind: 'open', x: 7.75, z: 29.1, ex: 2.52, ey: 0.11, assist: { no: 26 }, scorer: { no: 2 }, on };
const near = (a, b, e = 0.02) => a.every((v, i) => Math.abs(v - b[i]) < e);

// כל שער שאפשר לקבל מהנתונים, מכל מקום ובכל דרך
export const variants = [];
for (const body of ['R', 'L', 'H']) for (const kind of ['open', 'pen', 'free', 'corner', 'counter']) for (const assist of [null, { no: 7 }]) for (const own of [false, true]) {
  for (const [x, z] of [[0, 0.5], [0.4, 3], [-8, 5], [7.75, 29], [-20, 18], [0, 12.08], [30, 40], [-3, 9]]) for (const [ex, ey] of [[0, 1], [3.6, 0.11], [-3.6, 2.32], [1, 0.4]]) variants.push({ ...base, body, kind, assist: own ? null : assist, own, x, z, ex, ey });
}

test('הכדור נבעט מהמקום האמיתי ונכנס בנקודה האמיתית', () => {
  for (const g of variants) {
    const p = planPlay(g), b = p.ballAt(p.TG - 1e-6), k = p.ballAt(K0);
    assert.ok(near([b[0], b[1]], [Math.max(-HALF + 0.12, Math.min(HALF - 0.12, g.ex)), g.ey], 0.03), JSON.stringify([g.body, g.kind, g.x, g.z, b, g.ex, g.ey]));
    assert.ok(near([k[0], k[2]], [g.x, Math.max(0.7, g.z)], 0.03));
  }
});

test('תנועה רציפה ותקינה: בלי קפיצות, בלי NaN, והכדור לא מתחת לדשא', () => {
  for (const g of variants) {
    const p = planPlay(g);
    let last = null;
    for (let t = T0; t < T1; t += 0.05) {
      const b = p.ballAt(t);
      assert.ok(b.every(Number.isFinite) && b[1] > 0.1, `${g.body} ${g.kind} ${t} ${b}`);
      if (last) assert.ok(Math.hypot(b[0] - last[0], b[1] - last[1], b[2] - last[2]) < 3, `קפיצה ${JSON.stringify([g.body, g.kind, g.x, g.z, t, last, b])}`);
      last = b;
      for (const at of [p.scorerAt, p.assistAt, ...p.others.map((o) => o.at)]) if (at) { const s = at(t); assert.ok(s.every(Number.isFinite)); assert.ok(s[4] < 11, `מהר מדי ${s[4]} ${JSON.stringify([g.body, g.kind, g.assist, g.x, g.z, t])}`); }
    }
  }
});

test('אף שחקן לא עומד על מסלול הבעיטה', () => {
  for (const g of variants) {
    const p = planPlay(g);
    for (const o of p.others) for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const s = p.shotAt(u), w = o.at(K0 + u * p.FL);
      if (s[1] < 2 && g.z > 5) assert.ok(Math.hypot(w[0] - s[0], w[1] - s[2]) > 0.45, JSON.stringify([g.body, g.kind, g.x, g.z, g.ex, u, w.slice(0, 2), s]));
    }
  }
});

test('שער ברגל שמאל הוא תמונת ראי, ובשער עצמי אין חגיגה של הכובש', () => {
  assert.equal(planPlay(base).D.m, 1);
  assert.equal(planPlay({ ...base, body: 'L' }).D.m, -1);
  const own = planPlay({ ...base, own: true, assist: null, x: 1, z: 4 });
  const a = own.scorerAt(own.TG + 0.5), b = own.scorerAt(T1 - 1);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2.5);
});

test('השוער לפי התיאור: הכדור נכנס בנקודה האמיתית, ובנגיעה הוא נשבר בדרך', () => {
  for (const g of variants) for (const keeper of [{ act: 'touch' }, { act: 'wrong' }, { act: 'still' }, { act: 'legs' }, { act: 'rebound' }, { act: 'out' }, { act: 'over' }, { act: 'miss' }, { act: 'dive', side: 'R' }]) {
    const p = planPlay({ ...g, keeper }), b = p.ballAt(p.TG - 1e-6), K = p.keeper, tag = JSON.stringify([keeper, g.body, g.kind, g.x, g.z, g.ex, g.ey]);
    assert.ok(near([b[0], b[1]], [p.P1[0], p.P1[1]], 0.03), tag);
    assert.ok([K.x0, K.x1, K.z0, K.z1, K.at, K.rate, K.high].every(Number.isFinite), tag);
    if (K.touchAt) {
      assert.ok(K.touchAt > K0 && K.touchAt < p.TG, tag);
      const c = p.ballAt(K.touchAt); assert.ok(Math.hypot(c[0] - K.contact[0], c[1] - K.contact[1], c[2] - K.contact[2]) < 0.05, tag);
    }
    for (let u = 0; u < 1; u += 0.02) assert.ok(p.shotAt(u)[1] > 0.1, tag);
  }
});

test('בלי תיאור השוער תמיד מגיב לכיוון הכדור', () => {
  for (const g of variants) { const K = planPlay(g).keeper; assert.ok(['dive', 'late'].includes(K.mode)); assert.ok(g.ex === 0 || Math.abs(g.ex) < 1.4 || K.s === Math.sign(g.ex)); }
});
