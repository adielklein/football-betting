// 🎬 השידור החוזר: מרכיב את האצטדיון, השחקנים והמצלמות, ומצייר כל רגע.
// נטען רק בלחיצה (או מראש ברקע, כשיש כפתור של גול על המסך).
import * as T from 'three';
import { Player, gait, track, mixQ, keys } from './body.js';
import { cl, L, sm, mirror, layer } from './motion.js';
import { SWING, PLANT, BODY, HEAD, READY, PUSH, DIVE, HANDS, CHEER, cheer } from './moves.js';
import { planPlay, slowCamera, K0, HALF } from './play.js';
import { buildStadium, GW, GH } from './stadium.js';
import { replayKits, keeperKit, fanColors, wallColor } from './kit.js';

const W = 390;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const sway = (s) => Math.sin(s * 1.7) * 0.6 + Math.sin(s * 2.9 + 1) * 0.4;
const FONT = "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";

export function createReplay({ canvas, overlay, goal, shirts, venue }) {
  const p = planPlay(goal), { P0, P1, D, TG, FL, SA, A0, AK } = p, m = D.m;
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  const S = new T.Scene(), C = new T.PerspectiveCamera(40, 0.5, 0.05, 600), ink = overlay.getContext('2d');
  const kits = replayKits(shirts), mine = kits[goal.team - 1], theirs = kits[2 - goal.team];
  const place3 = buildStadium(S, { home: fanColors(kits[0]), away: fanColors(kits[1]), wall: wallColor(kits[0]), venue });
  place3.sun.position.set(-46 + P0[0] * 0.5, 44, 18 + P0[2] * 0.5); place3.sun.target.position.set(P0[0] * 0.5, 0, P0[2] * 0.5);

  const add = (kit, no, name, at) => { const q = new Player(kit, no, name); q.at = at; q.seed = ((Number(no) || 3) * 2.39) % 6.28; S.add(q.root); return q; };
  const scorer = add(goal.own ? theirs : mine, goal.scorer.no, goal.scorer.shirt, p.scorerAt);
  const helper = p.assistAt ? add(mine, goal.assist?.no || '', goal.assist?.shirt || '', p.assistAt) : null;
  const others = p.others.map((o) => { const q = add(o.isAtt ? mine : theirs, o.no, '', o.at); q.isAtt = o.isAtt; q.wall = o.wall; q.root.scale.setScalar(0.97 + ((o.no * 37) % 9) / 130); return q; });
  const gk = add(keeperKit(kits), p.gkNo, '', null);

  let H = 844, PR = 1;
  const size = () => {
    const r = canvas.getBoundingClientRect(), w = r.width || W, h = r.height || 844;
    H = (h / w) * W; C.aspect = w / h;
    R.setPixelRatio(1); R.setSize(Math.round(w * PR), Math.round(h * PR), false);
    const d = Math.min(3, window.devicePixelRatio || 1);
    overlay.width = Math.round(w * d); overlay.height = Math.round(h * d);
    ink.setTransform(overlay.width / W, 0, 0, overlay.width / W, 0, 0);
  };
  PR = Math.min(2, window.devicePixelRatio || 1); size();

  // ── תנועה
  // מזיז את השחקן לאורך המסלול ומחזיר תנוחה. look: לאן הוא מסתכל
  const walk = (q, t, look) => {
    const g = q.at(t), v = g[4], heading = Math.atan2(g[2], g[3]), facing = Math.atan2(look[0] - g[0], look[2] - g[1]), w = sm(v, 1.6, 3.4);
    q.ry = facing + wrap(heading - facing) * w;
    q.root.position.set(g[0], 0, g[1]); q.root.rotation.set(0, q.ry, 0);
    const pose = gait(g, wrap(heading - q.ry), t, q.seed);
    pose.ny = cl(wrap(facing - q.ry), -1, 1) * 0.75;
    return pose;
  };
  const show = (q, pose) => { q.set({ ...pose, L: null }); q.legs(pose.F[0], pose.F[1]); };
  const tmp = V();
  // בעיטה: הרגל העומדת נשארת איפה שנחתה, והבועטת פוגשת את הכדור. side=-1: רגל שמאל
  const strike = (q, pose, t, at, P, dir, power, side = 1) => {
    const k = t - at, w = sm(k, -0.34, -0.2) * (1 - sm(k, 0.36, 0.56));
    if (w <= 0) return pose;
    q.ry += wrap(dir.yaw + 0.12 * side - q.ry) * sm(k, -0.42, -0.16) * (1 - sm(k, 0.42, 0.75));
    q.root.rotation.y = q.ry; q.root.updateMatrixWorld(true);
    const local = (s, u, f) => q.root.worldToLocal(tmp.set(P[0] + dir.sx * s + dir.dx * f, u, P[2] + dir.sz * s + dir.dz * f)).clone();
    const body = keys(BODY, k), out = mixQ(pose, side > 0 ? body : mirror(body), w * power), turn = wrap(dir.yaw - q.ry);
    const sw = track(SWING, k), c = local(sw[0], sw[1], sw[2]), F = pose.F.map((f) => ({ ...f })), kick = F[side > 0 ? 1 : 0], hold = F[side > 0 ? 0 : 1];
    const wk = sm(k, -0.32, -0.17) * (1 - sm(k, 0.38, 0.56)), u = power < 1 && k > 0 ? 1 - (1 - power) * sm(k, 0, 0.12) * 0.75 : 1;
    kick.x = L(kick.x, c.x * u + (1 - u) * -0.1 * side, wk); kick.y = L(kick.y, L(0.12, c.y, u), wk); kick.z = L(kick.z, L(0.25, c.z, u), wk);
    kick.p = L(kick.p, sw[3], wk); kick.w = L(kick.w, turn + (sw[4] + (power < 1 ? -0.7 * sm(k, -0.15, -0.03) * (1 - sm(k, 0.1, 0.3)) : 0)) * side, wk);
    const pl = local(...PLANT), wh = sm(k, -0.27, -0.13) * (1 - sm(k, 0.2, 0.42)), up = sm(k, 0.06, 0.24);
    hold.x = L(hold.x, pl.x, wh); hold.z = L(hold.z, pl.z, wh); hold.y = L(hold.y, 0.085 + Math.sin(up * 0.8) * 0.135, wh);
    hold.p = L(hold.p, -up * 0.8 + 0.18 * (1 - sm(k, -0.14, -0.08)), wh); hold.w = L(hold.w, turn + 0.08 * side, wh);
    out.F = F;
    return out;
  };
  // נגיחה: ניתור, והמצח פוגש את הכדור
  const header = (q, pose, t) => {
    const k = t - K0, w = sm(k, -0.4, -0.22) * (1 - sm(k, 0.36, 0.55));
    if (w <= 0) return pose;
    q.ry += wrap(D.yaw - q.ry) * w;
    q.root.rotation.y = q.ry;
    const out = mixQ(pose, keys(HEAD, k), w), air = sm(k, -0.3, -0.2) * (1 - sm(k, 0.24, 0.34)), lift = Math.max(0, 0.4 - 4.9 * k * k) * (k > -0.29 && k < 0.29 ? 1 : 0);
    q.root.position.y = lift;
    out.F = pose.F.map((f, i) => ({ x: L(f.x, i ? -0.12 : 0.12, air), y: L(f.y, i ? 0.3 : 0.17, air), z: L(f.z, (i ? -0.34 : -0.12) + sm(k, -0.05, 0.12) * 0.3, air), p: L(f.p, -0.75, air), w: L(f.w, 0, air) }));
    return out;
  };

  // היד שעולה בחגיגה היא זו שלצד המצלמה
  const cel = p.celebrate, armSide = cel.dx > 0 ? 1 : -1;
  const chips = 46, chipGeo = new T.BufferGeometry(), chipDirs = Array.from({ length: chips }, (_, i) => [Math.sin(i * 12.9) * 0.5, Math.abs(Math.sin(i * 7.7)), Math.abs(Math.sin(i * 3.1))]);
  chipGeo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(chips * 3), 3));
  const turf = new T.Points(chipGeo, new T.PointsMaterial({ color: '#6f9a45', size: 0.035, transparent: true })); turf.frustumCulled = false; S.add(turf);

  const K = p.keeper;
  const reachFix = V();
  const keeperPose = (t, b) => {
    const s = (t - K.at) * K.rate, step = sm(s, 0, K.mode === 'out' ? 0.5 : 0.24), stays = K.mode === 'frozen' || K.mode === 'out', fly = stays ? 0 : sm(s, 0.2, 0.66), down = stays ? 0 : cl((s - 0.62) / 0.34);
    const shuffle = Math.sin((t + 1.4) * 4.2) * 0.05 * (1 - step);
    gk.root.position.set(L(K.x0 + shuffle, K.x1, step) + (fly * 0.2 + down * 0.12) * K.s, 0, L(K.z0, K.z1, step));
    gk.root.rotation.set(0, Math.atan2(b[0] - K.x0, Math.max(1, b[2] - K.z0)) * (1 - step) * 0.8, 0);
    let pose = mixQ({ ...READY, y: READY.y + Math.sin(t * 7) * 0.02 }, K.s > 0 ? PUSH : mirror(PUSH), step * (1 - fly) * (K.legs ? 0.15 : K.mode === 'frozen' ? 0.5 : 1));
    pose = mixQ(pose, K.s > 0 ? DIVE : mirror(DIVE), fly);
    if (fly > 0) {
      const high = K.high * (1 - down), roll = fly * L(1.42, 1.12, high) + down * 0.1;
      gk.root.rotation.z = -roll * K.s;
      gk.root.position.y = L(0, 0.24 + high * 0.55, fly) + Math.sin(fly * Math.PI) * 0.12 - down * 0.1;
      gk.root.position.x -= Math.sin(roll) * 0.35 * K.s;
    }
    gk.set(pose);
    // נגיעה: ההזזה הקטנה ששמה את היד בדיוק על הכדור, ברגע הנגיעה ומסביבו
    if (K.touchAt) gk.root.position.addScaledVector(reachFix, fly * (1 - down * 0.8));
  };
  if (K.touchAt) {
    keeperPose(K.touchAt, K.contact); gk.root.updateMatrixWorld(true);
    // 12 / 15: כפות הידיים. הקרובה לכדור נוגעת
    const palms = [12, 15].map((i) => gk.b[i].localToWorld(V(0, -0.1, 0))), hit = V(...K.contact);
    palms.sort((a, b) => a.distanceTo(hit) - b.distanceTo(hit));
    const f = sm((K.touchAt - K.at) * K.rate, 0.2, 0.66);
    if (f > 0.3) reachFix.copy(hit).sub(palms[0]).addScaledVector(V(K.s, 0, 0), -0.1).multiplyScalar(1 / f);
  }

  const sim = (t) => {
    const b = p.ballAt(t);
    place3.ball.position.set(...b);
    const spin = p.still && t < K0 ? 0 : t < K0 ? t * 20 : (p.still ? 0 : 20 * K0) + (t - K0) * (t < TG ? 34 : 9);
    place3.ball.rotation.set(-spin, spin * 0.12, spin * 0.2);
    let pose = walk(scorer, t, t < K0 ? b : P1);
    pose = p.head ? header(scorer, pose, t) : strike(scorer, pose, t, K0, P0, D, 1, m);
    if (goal.own) pose = layer(pose, HANDS, sm(t, TG + 0.5, TG + 1.1));
    else {
      const c = t - p.celebrate.at, run = pose; // קצת מתנופת הריצה נשאר בידיים ובגב, אחרת הן נראות מודבקות
      pose = layer(pose, armSide > 0 ? keys(CHEER, c) : mirror(keys(CHEER, c)), sm(c, -0.05, 0.4) * 0.86);
      pose.ny = Math.sin(c * 1.5) * 0.22; pose.sy += run.sy * 0.4; pose.sz += run.sz;
    }
    show(scorer, pose);
    if (helper) { pose = strike(helper, walk(helper, t, b), t, AK, A0, SA, 0.6 + (p.source === 'cross' ? 0.3 : 0)); show(helper, layer(pose, cheer(t, helper.seed), sm(t, TG + 0.15, TG + 0.6) * 0.9)); }
    for (const q of others) {
      pose = walk(q, t, b);
      if (q.isAtt) pose = layer(pose, cheer(t, q.seed), sm(t, TG + 0.12 + q.seed * 0.03, TG + 0.6 + q.seed * 0.03) * 0.9);
      else if (Math.floor(q.seed * 7) % 2) pose = layer(pose, HANDS, sm(t, TG + 0.5, TG + 1.05));
      show(q, pose);
    }
    keeperPose(t, b);
    const a = t - K0; turf.visible = !p.head && a > 0 && a < 0.9;
    if (turf.visible) {
      const at = chipGeo.attributes.position;
      chipDirs.forEach(([x, y, z], i) => { const f = 0.6 + z * 2.6; at.setXYZ(i, P0[0] + D.dx * f * a + D.sx * x * 1.6 * a, Math.max(0.01, (1 + y * 2.2) * a - 4.9 * a * a + 0.02), P0[2] + D.dz * f * a + D.sz * x * 1.6 * a); });
      at.needsUpdate = true; turf.material.opacity = 1 - sm(a, 0.6, 0.9);
    }
    place3.netAt(P1[0] + D.dx * 0.3, P1[1], t - TG);
    place3.crowd(t, sm(t, TG + 0.02, TG + 0.35), goal.team === 1);
    return b;
  };

  // ── שובל הבעיטה
  const TR = 70, trailGeo = new T.BufferGeometry(), trailColor = new Float32Array(TR * 8), idx = [];
  trailGeo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(TR * 6), 3)); trailGeo.setAttribute('color', new T.BufferAttribute(trailColor, 4));
  for (let i = 0; i < TR - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  trailGeo.setIndex(idx);
  const ribbon = new T.Mesh(trailGeo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, side: 2, depthWrite: false, fog: false, toneMapped: false })); ribbon.frustumCulled = false; S.add(ribbon);
  const trail = (u, alpha, width) => {
    ribbon.visible = u > 0 && alpha > 0.01;
    if (!ribbon.visible) return;
    for (let i = 0; i < TR; i++) {
      const k = i / (TR - 1), v = V(...p.shotAt(u * k)), side = V(...p.shotAt(Math.min(1, u * k + 0.01))).sub(v).normalize().cross(C.position.clone().sub(v)).normalize().multiplyScalar(width * (0.35 + 0.65 * k));
      trailGeo.attributes.position.setXYZ(i * 2, v.x - side.x, v.y - side.y, v.z - side.z); trailGeo.attributes.position.setXYZ(i * 2 + 1, v.x + side.x, v.y + side.y, v.z + side.z);
      for (const j of [0, 1]) trailColor.set([1, 0.86, 0.25, alpha * (0.15 + 0.85 * k)], (i * 2 + j) * 4);
    }
    trailGeo.attributes.position.needsUpdate = trailGeo.attributes.color.needsUpdate = true;
  };
  const ring = new T.Mesh(new T.RingGeometry(0.55, 0.72, 48), new T.MeshBasicMaterial({ color: '#ffd23f', transparent: true, depthWrite: false, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(P0[0], 0.02, P0[2]); S.add(ring);

  // ── מצלמות
  const cam = (pos, look, fov) => { C.position.copy(pos); C.lookAt(look); C.fov = fov; C.updateProjectionMatrix(); C.updateMatrixWorld(); };
  const project = (x, y, z) => { const v = tmp.set(x, y, z).project(C); return [((v.x + 1) * W) / 2, ((1 - v.y) * H) / 2]; };
  const calm = (t) => { let x = 0, z = 0; for (let i = -4; i <= 4; i++) { const b = p.ballAt(t + i * 0.09); x += b[0]; z += b[2]; } return [x / 9, z / 9]; };
  const back = V(-D.dx, 0, -D.dz), right = V(D.sx, 0, D.sz), sg = P0[0] >= 0 ? 1 : -1, px = P1[0];

  const shots = [];
  const shot = (name, seconds, draw) => { const from = shots.length ? shots[shots.length - 1].to : 0; shots.push({ name, from, to: from + seconds, draw }); };
  shot('play', TG + 2.75, (s) => {
    const t = s - 0.25; sim(t);
    const g = sm(t, K0, TG), [bx, bz] = calm(Math.min(t, K0)), z0 = Math.min(56, P0[2] + 24);
    cam(V(L(P0[0] * 0.35 + bx * 0.3, px * 0.1, g) + sway(s) * 0.08, L(13, 6.2, g) + sway(s + 3) * 0.06, L(z0, 19, g)), V(L(bx, px * 0.9, g), L(-0.6, 0.8, g), L(bz - 2, -0.5, g)), L(p.source === 'cross' ? 46 : 38, 40, g));
    trail(0, 0, 0);
    return t;
  });
  // הילוך איטי: עד הבעיטה לאט מאוד, הטיסה עצמה בערך שתי שניות
  const slope = cl(FL / 2.2, 0.17, 0.5), flight = (FL + 0.02) / slope;
  shot('slow', 1.7 + flight + 1.1, (s) => {
    const t = s < 1.7 ? K0 - 0.38 + s * 0.24 : s < 1.7 + flight ? K0 + 0.028 + (s - 1.7) * slope : TG + 0.03 + (s - 1.7 - flight) * 0.5;
    const b = sim(t), g = sm(t, K0 + Math.min(0.12, FL * 0.15), TG), end = slowCamera(P0, P1), h = p.head ? 0.5 : 0;
    const from = V(P0[0], 0.95 + h, P0[2]).addScaledVector(back, 4.6).addScaledVector(right, 3.1), to = V(end[0], 1.55, end[1]);
    const pos = from.lerp(to, g).addScaledVector(right, 1.1 * Math.sin(g * Math.PI)); pos.z = Math.max(1.6, pos.z);
    const f = sm(t, K0 + 0.08 * Math.min(1, FL), K0 + FL * 0.42);
    cam(pos.add(V(sway(s) * 0.03, sway(s + 2) * 0.03, 0)), V(L(P0[0] - 0.4 * m, L(b[0], px * 0.88, sm(t, TG - FL * 0.4, TG)), f), L(p.head ? 1.35 : 0.92, L(0.8, 1.1, cl(P1[1] / 2)), g), L(P0[2] - 0.6, L(Math.max(0, b[2] - 2), 0, g), f)), L(47, 44, g));
    trail(p.shotU(t), 0.75 * (1 - sm(t, TG + 0.1, TG + 0.5)), 0.055);
    return t;
  });
  const apart = Math.abs(px - K.x1) > 1.6 && ((K.mode === 'dive' && K.s !== Math.sign(px - K.x0)) || K.mode === 'frozen') ? 1 : 0;
  shot('entry', 5.4, (s) => {
    const t = s < 2.4 ? Math.max(TG - 0.62, K0 + 0.03) + (s / 2.4) * (Math.min(0.62, FL - 0.03) + 0.03) : TG + 0.03 + (s - 2.4) * 0.012;
    sim(t);
    const e = sm(s, 0, 5.4);
    // השוער רחוק מהכדור (טעה בצד / נשאר במקום): פריים רחב, שיראו את שניהם
    const mid = apart ? (px + K.x1 + (K.mode === 'dive' ? K.s * 1.1 : 0)) / 2 : 0, z = apart ? 2.4 : 0;
    cam(V(L(px * L(0.4, 1, e), mid, apart) + sway(s) * 0.02, L(1.5, 1.9, e), L(11.6, 9.6, sm(s, 0, 3)) + z), V(L(px * L(0.5, 0.78, sm(s, 0, 2.4)), mid, apart), L(1, 0.75, e), 0), 50 + 5 * apart);
    trail(p.shotU(t), 0.5, 0.03);
    entryLabels(s);
    return t;
  });
  // החגיגה: כמו מצלמת קו בטלוויזיה - מאחור ומהצד, השם והמספר על הגב, והקהל מולו
  const inner = V(cel.dz, 0, -cel.dx).multiplyScalar(cel.dx > 0 ? -1 : 1);
  const joyTime = (s) => cel.at + 0.3 + s * 0.78, JOY = 3.2;
  const joyCam = (s) => {
    const g = scorerAtSmooth(joyTime(s)), k = sm(s, 0, JOY), a = L(2.62, 2.05, k), d = L(4.9, 4.3, k);
    return [V(g[0], 0, g[1]).addScaledVector(V(cel.dx, 0, cel.dz), Math.cos(a) * d).addScaledVector(inner, Math.sin(a) * d), g];
  };
  const scorerAtSmooth = (t) => { let x = 0, z = 0; for (let i = -3; i <= 3; i++) { const g = p.scorerAt(t + i * 0.08); x += g[0]; z += g[1]; } return [x / 7, z / 7]; };
  const joyHidden = new Set();
  if (!goal.own) {
    // מי שעובר בין המצלמה לכובש או ממש עליו - לא בזווית הזאת
    for (const q of [...others, helper, { gk: 1 }]) for (let s = 0; q && s <= JOY; s += 0.1) {
      const [c, g] = joyCam(s), h = q.gk ? [K.x1, K.z1] : q.at(joyTime(s)), vx = g[0] - c.x, vz = g[1] - c.z, u = cl(((h[0] - c.x) * vx + (h[1] - c.z) * vz) / (vx * vx + vz * vz));
      if (Math.hypot(h[0] - c.x - vx * u, h[1] - c.z - vz * u) < 0.55 + 0.45 * u) { joyHidden.add(q.gk ? gk : q); break; }
    }
    shot('joy', JOY, (s) => {
      const t = joyTime(s); sim(t);
      const [c, g] = joyCam(s), k = sm(s, 0, JOY);
      cam(c.add(V(sway(s) * 0.04, L(1.75, 1.35, k) + sway(s + 2) * 0.03, 0)), V(g[0] + cel.dx * 0.1, 1.12, g[1] + cel.dz * 0.1), 40);
      trail(0, 0, 0);
      return t;
    });
  }
  shot('map', 6, (s) => {
    const t = TG + 0.5 + s * 0.36; sim(t);
    const e = sm(s, 0, 5), q = Math.max(p.dist, 11), mx = (P0[0] + px) / 2, mz = P0[2] / 2;
    cam(V(mx + sg * L(q * 0.5, q * 0.32, e), 7 + q * 0.62, mz + 10 + q * 0.68), V(mx, -q * 0.16 - 1.6, mz + 0.4), L(43, 40, e));
    trail(1, 0.95, 0.03 + q * 0.0024); ring.material.opacity = 0.95;
    ink.globalAlpha = sm(s, 0.4, 0.9);
    const a = project(P0[0], 0, P0[2]), c = project(...p.shotAt(0.5));
    pill(goal.scorer.name, cl(a[0], 70, W - 70), a[1] + 26, '#fff', 14); pill(`${Math.max(1, Math.round(p.dist))} מטר`, cl(c[0] + 48 * (c[0] > 280 ? -1 : 1), 45, W - 45), c[1], '#ffd23f', 15);
    ink.globalAlpha = 1;
    return t;
  });

  const pill = (text, x, y, bg, z = 15) => {
    ink.font = `900 ${z}px ${FONT}`; ink.textAlign = 'center'; ink.direction = 'rtl';
    const w = ink.measureText(text).width + 20;
    ink.fillStyle = bg; ink.beginPath(); if (ink.roundRect) ink.roundRect(x - w / 2, y - 15, w, 29, 14.5); else ink.rect(x - w / 2, y - 15, w, 29); ink.fill();
    ink.fillStyle = '#111'; ink.fillText(text, x, y + 5);
  };
  const line = (...pts) => { ink.beginPath(); pts.forEach((q, i) => (i ? ink.lineTo(...q) : ink.moveTo(...q))); ink.stroke(); };
  const entryLabels = (s) => {
    const a = sm(s, 2.5, 3);
    if (a <= 0) return;
    ink.globalAlpha = a;
    const X = GW / 2, side = px >= 0 ? 1 : -1, pt = project(px, P1[1], 0);
    ink.strokeStyle = 'rgba(255,255,255,0.25)'; ink.lineWidth = 1.2;
    for (const k of [1, 2]) { line(project(-X, (GH * k) / 3, 0), project(X, (GH * k) / 3, 0)); line(project(-X + (GW * k) / 3, 0, 0), project(-X + (GW * k) / 3, GH, 0)); }
    const col = cl(Math.floor(((px + X) / GW) * 3), 0, 2), row = cl(Math.floor((P1[1] / GH) * 3), 0, 2), x0 = -X + (GW * col) / 3, y0 = (GH * row) / 3;
    ink.fillStyle = 'rgba(255,210,63,0.2)'; ink.beginPath(); [[x0, y0], [x0 + GW / 3, y0], [x0 + GW / 3, y0 + GH / 3], [x0, y0 + GH / 3]].forEach(([x, y], i) => ink[i ? 'lineTo' : 'moveTo'](...project(x, y, 0))); ink.fill();
    const pulse = (s * 1.2) % 1;
    ink.strokeStyle = `rgba(255,210,63,${1 - pulse})`; ink.lineWidth = 3; ink.beginPath(); ink.arc(pt[0], pt[1], 9 + pulse * 24, 0, 7); ink.stroke();
    ink.fillStyle = '#ffd23f'; ink.beginPath(); ink.arc(pt[0], pt[1], 6.5, 0, 7); ink.fill(); ink.strokeStyle = '#111'; ink.lineWidth = 1.5; ink.stroke();
    const floor = project(px, 0, 0), post = project(HALF * side, 0, 0), y = floor[1] + 26, k = sm(s, 2.9, 3.5), gapM = HALF - Math.abs(px);
    if (Math.abs(px) > 1) {
      ink.strokeStyle = '#ffd23f'; ink.lineWidth = 2.5; line([floor[0], y], [L(floor[0], post[0], k), y]); line([floor[0], y - 6], [floor[0], y + 6]); if (k >= 1) line([post[0], y - 6], [post[0], y + 6]);
      if (k > 0.6) pill(gapM < 0.35 ? 'צמוד לקורה' : `${gapM.toFixed(1)} מ׳ מהקורה`, cl((floor[0] + post[0]) / 2, 75, W - 75), y + 26, '#ffd23f', 16);
    } else if (k > 0.6) pill('באמצע השער', cl(floor[0], 75, W - 75), y + 10, '#ffd23f', 16);
    if (s > 3.4) pill(P1[1] < 0.3 ? 'צמוד לדשא' : P1[1] > 2.05 ? 'מתחת למשקוף' : `גובה ${P1[1].toFixed(1)} מ׳`, cl(pt[0] - 82 * side, 62, W - 62), P1[1] > 1.4 ? pt[1] + 30 : pt[1] - 26, '#fff', 14);
    ink.globalAlpha = 1;
  };

  const duration = shots[shots.length - 1].to;
  return {
    duration,
    shots: shots.map(({ name, from, to }) => ({ name, from, to })),
    // מצייר את הרגע s (שניות) ומחזיר { shot, s, scored }
    render(at) {
      const s = cl(at, 0, duration - 1e-3), i = shots.findIndex((x) => s < x.to), cur = shots[i], local = s - cur.from;
      ink.clearRect(0, 0, W, H); ring.material.opacity = 0;
      const t = cur.draw(local);
      // מי שממש צמוד לעדשה לא מוצג - אחרת רואים רק גב
      const close = cur.name === 'slow' || cur.name === 'entry', joy = cur.name === 'joy';
      for (const q of [...others, helper]) if (q) q.root.visible = joy ? !joyHidden.has(q) : !close || Math.hypot(q.root.position.x - C.position.x, q.root.position.z - C.position.z) > 2.2;
      // בזווית של נקודת הכניסה: מי שעומד בין המצלמה לכדור לא מוצג
      const inWay = (q) => { const c = C.position, r = q.root.position, vx = px - c.x, vz = -c.z, u = ((r.x - c.x) * vx + (r.z - c.z) * vz) / (vx * vx + vz * vz); return u > 0 && u < 0.85 && Math.hypot(r.x - c.x - vx * u, r.z - c.z - vz * u) < 1.5; };
      if (cur.name === 'entry') { for (const q of [...others, helper]) if (q && inWay(q)) q.root.visible = false; }
      scorer.root.visible = cur.name === 'entry' ? !inWay(scorer) : cur.name !== 'slow' || t < K0 + 0.2 || Math.hypot(scorer.root.position.x - C.position.x, scorer.root.position.z - C.position.z) > 2;
      gk.root.visible = !(joy && joyHidden.has(gk));
      R.render(S, C);
      // הצללה בקצוות, כמו עדשה
      const shade = ink.createRadialGradient(W / 2, H * 0.47, H * 0.27, W / 2, H * 0.47, H * 0.67); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.65)');
      ink.globalCompositeOperation = 'destination-over'; ink.fillStyle = shade; ink.fillRect(0, 0, W, H); ink.globalCompositeOperation = 'source-over';
      const after = t - TG;
      if (!goal.own && ((cur.name === 'play' && after > 0 && after < 1.6) || (cur.name === 'slow' && after > 0.03))) {
        const k = cl((cur.name === 'play' ? after : after * 2.2) / 0.16), z = L(2, 1, k);
        ink.save(); ink.globalAlpha = cur.name === 'play' ? cl((1.6 - after) * 3) : 1; ink.translate(W / 2, H * 0.28); ink.scale(z, z); ink.rotate(-0.05);
        ink.font = `900 72px ${FONT}`; ink.textAlign = 'center'; ink.direction = 'rtl'; ink.lineWidth = 12; ink.strokeStyle = '#0a1024'; ink.lineJoin = 'round'; ink.strokeText('גוללל!', 0, 0); ink.fillStyle = '#ffd23f'; ink.fillText('גוללל!', 0, 0); ink.restore();
      }
      // מעבר בין זוויות
      const next = cur.to - s, wipe = i && local < 0.34 ? 0.5 + (local / 0.34) * 0.5 : i < shots.length - 1 && next < 0.3 ? 0.5 - (next / 0.3) * 0.5 : null;
      if (wipe != null) {
        const x = L(600, -600, wipe) + W / 2;
        ink.save(); ink.transform(1, 0, -0.25, 1, H * 0.125, 0); ink.fillStyle = mine.shirt; ink.fillRect(x - 310, 0, 620, H); ink.fillStyle = '#15161a'; ink.fillRect(x - 235, 0, 470, H); ink.restore();
        ink.font = `900 44px ${FONT}`; ink.textAlign = 'center'; ink.direction = 'ltr'; ink.fillStyle = '#fff'; ink.fillText('GAMBALL', x, H / 2);
      }
      return { shot: cur.name, index: i, s: local, scored: after > 0.25 || i > 1 };
    },
    size,
    // הטלפון מתקשה: קודם רזולוציה, ובסוף בלי צללים
    lower() {
      if (PR > 1) { PR = Math.max(1, PR * 0.75); size(); } else if (R.shadowMap.enabled) { R.shadowMap.enabled = false; S.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
    },
    dispose() {
      S.traverse((o) => { if (o.isInstancedMesh || o.isPoints || o.isLineSegments) o.geometry.dispose(); if (o.skeleton) o.skeleton.dispose(); });
      R.dispose(); R.forceContextLoss();
    }
  };
}
