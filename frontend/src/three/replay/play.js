// מתכנן את המהלך של שער אחד מהנתונים (backend/services/goalReplays.js). טהור, בלי ציור.
//
// אמיתי: מאיפה בעטו, איפה הכדור נכנס, הרגל, המבשל והמספרים שעל הדשא.
// השלמה: מאיפה בא הבישול, איפה עמדו השאר, מסלול הכדור באוויר והשוער.
//
// מערכת הצירים: השער ב-z=0, המגרש ב-z חיובי, x=0 באמצע השער וחיובי לימין של
// מי שמתקיף. זמנים בשניות; K0 = הבעיטה, TG = הכדור חוצה את הקו.
import { cl, L, sm, path } from './motion.js';

export const K0 = 1.62, T0 = -1.4, T1 = 9, HALF = 3.66, NET = 2.2, R = 0.112;
const HEAD_Y = 2.13;

const seeded = (text) => {
  let s = 7;
  for (const c of String(text)) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
};
// כיוון מ-a אל b: קדימה (d), ימינה (s) והזווית
export const dirOf = (a, b, m = 1) => {
  const x = b[0] - a[0], z = b[2] - a[2], n = Math.hypot(x, z) || 1, dx = x / n, dz = z / n;
  return { dx, dz, sx: -dz * m, sz: dx * m, yaw: Math.atan2(dx, dz), m };
};
export const rel = (P, D, s, f) => [P[0] + D.sx * s + D.dx * f, P[2] + D.sz * s + D.dz * f];
const segDist = (x, z, a, b) => {
  const vx = b[0] - a[0], vz = b[1] - a[1], u = cl(((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz || 1));
  const px = a[0] + vx * u, pz = a[1] + vz * u;
  return { d: Math.hypot(x - px, z - pz), px, pz };
};

// איפה מצלמת ההילוך האיטי מסיימת, מול השער [x, z]
export const slowCamera = (P0, P1) => [P1[0] * 0.75 + (P0[0] - P1[0]) * 0.12, cl(P0[2] * 0.55, 5.6, 9.6)];

export function planPlay(goal) {
  const rnd = seeded(goal.id + goal.minute);
  const head = goal.body === 'H', m = goal.body === 'L' ? -1 : 1;
  const P0 = [cl(goal.x, -33, 33), head ? HEAD_Y : R, cl(goal.z, 0.7, 60)];
  const P1 = [cl(goal.ex, -HALF + 0.12, HALF - 0.12), goal.ey, 0];
  const dist = Math.hypot(P1[0] - P0[0], P0[2]);
  const pen = goal.kind === 'pen', free = goal.kind === 'free', still = pen || free;
  const FL = cl(dist / (pen ? 20 : head ? 13 : L(16, 24.5, cl(dist / 30))), 0.3, 1.5);
  const TG = K0 + FL;
  const D = dirOf(P0, P1, m);

  // ── מסלול הבעיטה
  // מה השוער עשה: מהתיאור של המשחק (goal.keeper), או null = לא ידוע
  let act = goal.keeper?.act || null;
  if (act === 'over' && (head || P0[2] < 6)) act = 'out';
  if (act === 'legs' && (P1[1] > 0.8 || P0[2] < 2)) act = 'miss';
  if (act === 'touch' && P0[2] < 2.5) act = 'miss';
  const over = act === 'over';
  const low = !over && !head && goal.ey < 0.4 && dist > 14;
  // הקפצה: הקשת עוברת מעל השוער שיצא
  const arc = over ? Math.max(1.2, 2.95 - L(P0[1], P1[1], 0.55)) : head ? 0.12 : low ? 0.95 * cl(dist / 30, 0.3, 1.1) : free ? 1.5 : cl(dist * 0.035, 0.04, 0.9);
  const curl = still && !free ? 0 : m * 0.55 * cl(dist / 30);
  const flight = (u) => {
    const x = L(P0[0], P1[0], u) + 4 * curl * u * (1 - u) * (1 - u * 0.3), z = L(P0[2], 0, u);
    if (low) return [x, R + (u < 0.8 ? Math.sin((u / 0.8) * Math.PI) * arc : Math.abs(Math.sin(((u - 0.8) / 0.2) * Math.PI)) * 0.14) + (P1[1] - R) * u, z];
    return [x, Math.max(R, L(P0[1], P1[1], u) + 4 * arc * u * (1 - u)), z];
  };
  // נגיעה: עד היד הכדור עף מעט לכיוון השוער, וממנה נשבר לנקודה שבה נכנס באמת
  const hitZ = cl(P0[2] * 0.18, 0.35, 0.8), hitU = 1 - hitZ / P0[2], touch = act === 'touch';
  const toKeeper = P1[0] >= (pen ? 0 : cl(P0[0] * 0.1, -1.3, 1.3)) ? -1 : 1;
  const bend = (u) => { const p = flight(u), k = u / hitU; return [p[0] + toKeeper * 0.42 * k * k, Math.max(R, p[1] - (P1[1] > 0.7 ? 0.16 : 0) * k * k), p[2]]; };
  const contact = touch ? bend(hitU) : null;
  const shotAt = (u) => {
    if (!touch) return flight(u);
    if (u <= hitU) return bend(u);
    const k = (u - hitU) / (1 - hitU);
    return [L(contact[0], P1[0], k), L(contact[1], P1[1], k), L(contact[2], 0, k)];
  };
  const shotU = (t) => { const u = cl((t - K0) / FL); return head ? u : 1 - Math.pow(1 - u, 1.16); };

  // ── מאיפה הכדור מגיע
  const near = P0[0] >= 0 ? 1 : -1;
  let source = 'dribble', A0 = null, AK = 0.32;
  if (still) source = 'still';
  else if (goal.kind === 'corner' && (goal.assist || head)) { source = 'cross'; A0 = [(rnd() < 0.5 ? 1 : -1) * 33.6, R, 0.5]; }
  else if (head || goal.own) { source = 'cross'; A0 = [near * (goal.own ? 21 : 24), R, cl(P0[2] + 6, 9, 26)]; }
  else if (goal.assist) {
    source = 'pass';
    const dz = P0[2] < 9 ? 2 : 8.4;
    A0 = [P0[0] + m * 7.75, R, cl(P0[2] + dz, 1.5, 58)];
    if (Math.abs(A0[0]) > 32) A0[0] = P0[0] - m * 7.75;
  } else if (P0[2] < 11) { source = 'loose'; A0 = [P0[0] + m * 4.5, R, P0[2] + 1.5]; }
  if (source === 'cross') AK = K0 - cl(Math.hypot(A0[0] - P0[0], A0[2] - P0[2]) / 19, 0.7, 1.3);

  // ── הכובש
  const k = cl((P0[2] - 0.3) / 3, 0.12, 1); // קרוב לשער לא ממשיכים לרוץ לתוך הרשת
  const R0 = (s, f) => rel(P0, D, s, f);
  let way;
  if (head) way = [[-1.4, ...R0(-1, -8)], [0.4, ...R0(-0.5, -3.6)], [K0 - 0.32, ...R0(-0.1, -0.95)], [K0, ...R0(0, -0.24)], [K0 + 0.34, ...R0(0, 0.35 * k)], [K0 + 0.9, ...R0(0.1, 1.2 * k)]];
  else {
    way = pen ? [[-1.4, ...R0(-2.2, -4.8)], [0.3, ...R0(-2.2, -4.8)], [0.85, ...R0(-1.7, -3.7)], [1.2, ...R0(-1, -2.05)]]
      : free ? [[-1.4, ...R0(-2.4, -5.4)], [0.1, ...R0(-2.4, -5.4)], [0.75, ...R0(-1.8, -4)], [1.2, ...R0(-1, -2.1)]]
        : [[-1.4, ...R0(-6.4, -13)], [-0.5, ...R0(-4.5, -8.9)], [0.4, ...R0(-2.5, -4.7)], [1.1, ...R0(-1, -1.9)]];
    way.push([K0 - 0.13, ...R0(-0.32, -0.58)], [K0, ...R0(-0.22, -0.22)], [K0 + 0.15, ...R0(-0.14, 0.16)], [K0 + 0.42, ...R0(-0.02, 0.3 + 0.68 * k)], [K0 + 0.9, ...R0(0.15, 0.4 + 1.7 * k)]);
  }
  // חוגגים לכיוון דגל הקרן, במקום שיש אליו מספיק דרך
  const tc = Math.max(TG, K0 + 1) + 0.3, E = R0(0.2, (head ? 1.3 : 2.3) * k);
  const spots = [[near * 27, 6], [-near * 27, 6], [near * 26, 30], [-near * 26, 30]];
  const target = spots.find(([x, z]) => Math.hypot(x - E[0], z - E[1]) > 13.5) || spots[1];
  const cn = Math.hypot(target[0] - E[0], target[1] - E[1]), cx = (target[0] - E[0]) / cn, cz = (target[1] - E[1]) / cn;
  if (goal.own) way.push([tc, ...E], [tc + 3, E[0] + 0.3, E[1] + 0.4]);
  else way.push([tc, E[0] + cx * 0.4, E[1] + cz * 0.4], [tc + 0.6, E[0] + cx * 2.3, E[1] + cz * 2.3], [tc + 1.3, E[0] + cx * 6.2, E[1] + cz * 6.2], [tc + 2.9, E[0] + cx * 13.5, E[1] + cz * 13.5]);
  const scorerAt = path(way, T0, T1, m > 0 || head ? K0 - 0.13 : null, m < 0 ? K0 - 0.13 : null);

  // ── המבשל
  let SA = null, assistAt = null;
  if (A0 && source !== 'loose') {
    SA = dirOf(A0, P0);
    const Q = (s, f) => rel(A0, SA, s, f);
    assistAt = path([[-1.4, ...Q(-1.6, -4.6)], [AK - 0.82, ...Q(-0.8, -2)], [AK - 0.13, ...Q(-0.3, -0.45)], [AK, ...Q(-0.22, -0.2)], [AK + 0.4, ...Q(0, 0.55)], [AK + 1.05, ...Q(0.4, 1.6)], [TG + 0.35, ...Q(1, 3.2)], [TG + 1.5, ...Q(2, 7.5)], [TG + 3.2, ...Q(3, 14)]], T0, T1, AK - 0.13);
  }

  const ballAt = (t) => {
    if (t >= TG) {
      const a = t - TG, p = cl(a / 0.13), r = cl((a - 0.13) / 0.8), fall = Math.max(R, P1[1] - 4.9 * a * a), landed = P1[1] - 4.9 * a * a <= R;
      return [P1[0] + D.dx * (0.3 * p) - D.dx * 0.1 * r, landed ? R + Math.abs(Math.sin(r * 7)) * (1 - r) * 0.14 : fall, p < 1 ? -NET * p - 0.28 * Math.sin(p * 1.57) : -NET - 0.28 + 0.8 * (1 - (1 - r) ** 2)];
    }
    if (t >= K0) return shotAt(shotU(t));
    if (source === 'still') return P0;
    if (source === 'dribble') {
      const g = scorerAt(t), v = Math.hypot(g[2], g[3]) || 1, lead = 0.78 + 0.14 * Math.sin(t * 5), w = sm(t, K0 - 0.62, K0);
      return [L(g[0] + (g[2] / v) * lead, P0[0], w), R, L(g[1] + (g[3] / v) * lead, P0[2], w)];
    }
    if (t < AK) { const back = AK - t; return [A0[0] - (SA ? SA.dx : 0) * back * 0.9, R, A0[2] - (SA ? SA.dz : 0) * back * 0.9]; }
    const u = (t - AK) / (K0 - AK);
    if (source === 'cross') return [L(A0[0], P0[0], u), L(R, P0[1], u) + 4 * (head ? 2.3 : 1.5) * u * (1 - u), L(A0[2], P0[2], u)];
    const e = 1 - (1 - u) ** 1.45;
    return [L(A0[0], P0[0], e), R, L(A0[2], P0[2], e)];
  };

  // ── השוער. לפי התיאור כשיש; אחרת מזנק לכיוון הכדור ולא מגיע (המחשה).
  // mode: dive | late (הכדור קרוב, מגיב מאוחר) | frozen | down (כבר על הדשא אחרי הדיפה) | out
  const bias = pen ? 0 : cl(P0[0] * 0.1, -1.3, 1.3);
  const s = P1[0] - bias >= 0 ? 1 : -1;
  const reach = P1[0] - s * (touch ? 1.75 : 2.1); // הנקודה שממנה הידיים נגמרות קצת לפני הכדור
  const step = s * (reach - bias), close = step < -0.35;
  const kz0 = pen ? 0.3 : cl(P0[2] * 0.25, 0.4, 1.35), kz1 = pen ? 0.3 : cl(P0[2] * 0.18, 0.3, 0.95);
  const late = Math.max(TG - 0.62, K0 + 0.05), high = cl((P1[1] - 0.3) / 1.9);
  const base = { mode: 'dive', s, x0: bias, x1: bias + s * cl(step, 0, 1.25), z0: kz0, z1: kz1, at: pen ? K0 - 0.1 : late, rate: 1, high };
  let keeper = base;
  if (touch) {
    // היד על הכדור בדיוק ברגע השבירה (scene.js מיישר את היד לנקודה)
    let a = K0, b = TG;
    for (let n = 0; n < 24; n++) { const t = (a + b) / 2; if (shotU(t) < hitU) a = t; else b = t; }
    const at = Math.max(a - 0.6, K0 - (pen ? 0.12 : 0.04)), x0 = close ? P1[0] - s * 1.75 : bias;
    keeper = { ...base, x0, x1: close ? x0 : bias + s * Math.max(0, step), at, rate: cl(0.6 / Math.max(0.12, a - at), 1, 2.4), touchAt: a, contact };
  } else if (act === 'wrong' || (act === 'dive' && goal.keeper.side && Math.abs(P1[0]) > 0.4 && (goal.keeper.side === 'L' ? 1 : -1) !== s)) {
    keeper = { ...base, s: -s, x1: bias - s, high: 0.15 };
  } else if (act === 'still' || act === 'legs') {
    const x = act === 'legs' ? P1[0] : Math.abs(P1[0] - bias) > 1.05 ? bias : P1[0] - s * 1.05;
    keeper = { ...base, mode: 'frozen', x0: x, x1: x, legs: act === 'legs' };
    if (keeper.legs) { const u = 1 - kz1 / P0[2]; keeper.x0 = keeper.x1 = flight(u)[0]; keeper.z0 = kz1; }
  } else if (act === 'rebound') {
    keeper = { ...base, mode: 'down', x0: P1[0] - s * 2.7, at: K0 - 1.5, high: 0, z0: kz1, z1: kz1 };
    keeper.x1 = keeper.x0;
  } else if (act === 'out' || over) {
    const z = over ? P0[2] * 0.45 : Math.min(4.5, P0[2] * 0.6), x = over ? flight(1 - z / P0[2])[0] : P1[0] - s * 3.1;
    keeper = { ...base, mode: 'out', x0: x - (over ? 0 : s * 0.8), x1: x, z0: z - (over ? 0.8 : 0), z1: z, at: K0 - 0.35 };
  } else if (close) {
    const x = Math.abs(P1[0] - bias) > 0.95 ? bias : P1[0] - s * 0.95;
    keeper = { ...base, mode: 'late', x0: x, x1: x, at: TG - (pen ? 0.4 : 0.36) };
  }

  // ── שאר השחקנים, לפי המערך
  const crowd = !still && (head || goal.kind === 'corner' || goal.own || P0[2] < 11);
  const attTeam = goal.team, all = goal.on || [];
  const byDepth = (list) => [...list].sort((a, b) => b[2] - a[2]);
  const att = byDepth(all.filter((q) => q[0] === attTeam && q[2] > 0)).slice(0, crowd ? 5 : 4);
  const def = all.filter((q) => q[0] !== attTeam && q[2] > 0).sort((a, b) => a[2] - b[2]).slice(0, 8);
  const gkNo = (all.find((q) => q[0] !== attTeam && q[2] === 0) || [0, 1])[1] || 1;
  const spotsOf = (list, isAtt) => list.map(([, no, line, side], i) => {
    const q = line / 100, w = ((side - 50) / 50) * (isAtt ? 1 : -1), j = () => (rnd() - 0.5) * 1.6;
    if (pen) return { no, isAtt, x: (i - (list.length - 1) / 2) * (isAtt ? 5.2 : 3.4) + j() + (isAtt ? 1.2 : 0), z: 17.6 + rnd() * 2.2 };
    if (crowd) return { no, isAtt, x: w * (isAtt ? 7 : 7.5) + j() * 1.6, z: isAtt ? L(24, 4.5, q) + j() : L(3.2, 13, cl((q - 0.2) * 1.7)) + j() };
    const zl = cl(P0[2] * 0.42, 5, 22);
    return { no, isAtt, x: w * L(20, 9, isAtt ? q : 0.2) + P0[0] * 0.25 + j(), z: isAtt ? L(P0[2] + 14, Math.max(6.5, zl), q) + j() : zl + (line > 40 ? 8 + rnd() * 4 : 0) + j() };
  });
  const others = [...spotsOf(att, true), ...spotsOf(def, false)];
  if (free) others.filter((o) => !o.isAtt).slice(-4).forEach((o, i) => { const [x, z] = rel(P0, D, 1.35 + i * 0.62, 9.15); o.x = x; o.z = z; o.wall = true; });
  else if (!still && !head) { const o = others.filter((q) => !q.isAtt).sort((a, b) => Math.hypot(a.x - P0[0], a.z - P0[2]) - Math.hypot(b.x - P0[0], b.z - P0[2]))[0]; if (o) [o.x, o.z] = rel(P0, D, -1.5, 2.6); }
  const run = Array.from({ length: 24 }, (_, i) => scorerAt(-0.6 + i * 0.13));
  const push = (o, px, pz, min) => { let dx = o.x - px, dz = o.z - pz, d = Math.hypot(dx, dz); if (d >= min) return; if (d < 0.01) { dx = 0.7; dz = 0.7; d = 1; } o.x += (dx / d) * (min - d); o.z += (dz / d) * (min - d); };
  const slowEnd = slowCamera(P0, P1), sight = [[rel(P0, D, 1, -0.5), rel(P0, D, 3.4, -5.2), 1.9], [rel(P0, D, 3.4, -5.2), slowEnd, 1.6], [slowEnd, [P1[0], 0], 1.6], [[P1[0], 11.4], [P1[0], 1], 1.7]];
  for (let n = 0; n < 40; n++) {
    for (const o of others) {
      if (!o.wall) {
        let q = segDist(o.x, o.z, [P0[0], P0[2]], [P1[0], 0]); push(o, q.px, q.pz, 1.2);
        if (source === 'pass' || source === 'loose') { q = segDist(o.x, o.z, [A0[0], A0[2]], [P0[0], P0[2]]); push(o, q.px, q.pz, 1.2); }
        for (const g of run) push(o, g[0], g[1], 1.5);
        // המצלמות: ההילוך האיטי (מאחורי הבועט ועד מול השער) והמבט על נקודת הכניסה
        for (const [a, b, min] of sight) { q = segDist(o.x, o.z, a, b); push(o, q.px, q.pz, min); }
        push(o, keeper.x1, keeper.z1, 2.1);
        for (const p of others) if (p !== o) push(o, p.x, p.z, 1.5);
      }
      o.x = cl(o.x, -32.5, 32.5); o.z = Math.max(1, o.z);
    }
  }
  others.forEach((o, i) => {
    const back = pen || o.wall ? 0 : 5 + rnd() * 2.5, joy = o.isAtt;
    // אחרי הגול: המתקיפים לכיוון החגיגה, בלי לעבור לפני המצלמה שלה
    const ex = E[0] + cx * (4 + i), ez = E[1] + cz * (4 + i) + 4 + (i % 3);
    o.path = [[-1.4, o.x * 1.08, o.z + back], [0.6, o.x * 1.03, o.z + back * 0.4], [TG, o.x, o.z], [TG + 0.6, o.x + (joy ? cx * 0.4 : 0.1), o.z + (joy ? 0.3 : -0.1)], [TG + 3.2, joy ? L(o.x, ex, 0.55) : o.x + 0.2, joy ? L(o.z, Math.max(2, ez), 0.55) : o.z - 0.3]];
    o.at = path(o.path, T0, T1);
  });

  return { goal, P0, P1, D, SA, A0, AK, FL, TG, dist, head, pen, still, source, low, shotAt, shotU, ballAt, scorerAt, assistAt, keeper, others, gkNo, celebrate: { from: E, dx: cx, dz: cz, at: tc } };
}
