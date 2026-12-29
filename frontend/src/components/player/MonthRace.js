import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { avatarUrl, getAvatar } from '../../avatars';
import { reducedMotion } from '../../services/motion';
import { reportActivity } from '../../services/activity';
import { MONTHS } from '../../services/wrappedSlides';
import { prepareRace, gameLine, stepSeconds, finalCards, dayText, fmtPts } from '../../services/monthRace';

// 🏁 המרוץ של החודש: הטבלה זזה משחק אחרי משחק, השורה של מי שצופה בזהב, ובסוף
// פודיום והקו שלו לאורך החודש. מצויר על קנבס בזמן אמת, בלי קובץ וידאו.
// נגיעה עוצרת וממשיכה.

const COLORS = ['#e0783e', '#d9509b', '#4cc3dd', '#35c9a0', '#a154dd', '#e8493c', '#6fb84b', '#5a62e0', '#d9b93b', '#ef8f2f', '#5296dc', '#8b93a7'];
const W = 390;
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const sm = (t, a, b) => { const x = cl((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const L = (a, b, k) => a + (b - a) * k;
const INTRO = 2.2;
const OUTRO = 4.2;

function drawRace(c, H, d, imgs, font, month, t) {
  const F = (w, z) => `${w} ${z}px ${font}`;
  const text = (s, x, y, f, color, align = 'right', max = 0) => {
    c.font = f; c.fillStyle = color; c.textAlign = align;
    let v = s;
    if (max && c.measureText(v).width > max) { while (v.length > 1 && c.measureText(`${v}…`).width > max) v = v.slice(0, -1); v = `${v.trim()}…`; }
    c.fillText(v, x, y);
    return c.measureText(v).width;
  };
  const box = (x, y, w, h, r, color) => { c.fillStyle = color; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fill(); };
  const face = (i, x, y, z) => {
    const im = imgs[i];
    if (im && im.complete && im.naturalWidth) return c.drawImage(im, x - z / 2, y - z / 2, z, z);
    c.fillStyle = COLORS[i % COLORS.length]; c.beginPath(); c.arc(x, y, z * 0.44, 0, 7); c.fill();
    text(String(d.players[i].name).trim().charAt(0), x, y + z * 0.17, F(900, z * 0.48), '#fff', 'center');
    return undefined;
  };
  const { n, me } = d, step = stepSeconds(n), t1 = INTRO + n * step + 0.6;

  c.direction = 'rtl';
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0f3d2a'); bg.addColorStop(1, '#071d16');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 80; y < H; y += 160) c.fillRect(0, y, W, 80);

  const intro = 1 - sm(t, INTRO - 0.5, INTRO), out = sm(t, t1, t1 + 0.6);
  if (intro > 0) {
    const y = H / 2 - 150 + (1 - sm(t, 0, 0.6)) * 20;
    c.globalAlpha = intro;
    text('🏁', W / 2, y, F(400, 60), '#fff', 'center');
    text(`המרוץ של ${MONTHS[month - 1]}`, W / 2, y + 68, F(900, 34), '#fff', 'center');
    text(`${n === 1 ? 'משחק אחד' : `${n} משחקים`} · ${d.players.length === 1 ? 'שחקן אחד' : `${d.players.length} שחקנים`}`, W / 2, y + 98, F(600, 15), '#a9cfbd', 'center');
    if (me >= 0) { face(me, W / 2, y + 185, 100 + Math.sin(t * 5) * 3); text('איפה סיימת?', W / 2, y + 272, F(800, 20), '#ffd23f', 'center'); }
  }

  if (t > INTRO - 0.4 && out < 1) {
    const alpha = sm(t, INTRO - 0.3, INTRO + 0.1) * (1 - out);
    const cur = cl((t - INTRO) / step, 0, n), k = Math.min(n - 1, Math.floor(cur)), fr = cur - k, mv = sm(fr, 0.12, 0.74);
    const g = d.games[k];
    c.globalAlpha = alpha;
    text(dayText(g.at), 336, 62, F(900, 24), '#fff');
    text(`משחק ${k + 1} מתוך ${n}`, 14, 61, F(600, 12.5), '#a9cfbd', 'left');
    box(14, 76, 362, 4, 2, 'rgba(255,255,255,0.13)');
    const pw = 362 * (cur / n); box(376 - pw, 76, pw, 4, 2, '#ffd23f');
    box(14, 90, 362, 62, 14, '#1f4a39'); box(166, 98, 58, 27, 8, '#fff');
    c.direction = 'ltr'; text(`${g.s2} - ${g.s1}`, W / 2, 117, F(900, 17), '#111', 'center'); c.direction = 'rtl';
    text(g.t1, 233, 117, F(800, 15), '#fff', 'left', 136); text(g.t2, 157, 117, F(800, 15), '#fff', 'right', 136);
    const line = gameLine(d, k);
    text(line.text, W / 2, 143, F(800, 13), line.gold ? '#ffd23f' : '#cfe6db', 'center', 345);

    // כשיש יותר שחקנים ממה שנכנס למסך: הראשונים, והשורה שלי תמיד בתחתית
    const top = 172, room = H - top - 84, fit = Math.max(3, Math.floor(room / 31)), shown = Math.min(fit, d.players.length);
    const rh = Math.min(50, room / shown), small = rh < 38;
    const max = Math.max(6, ...d.cum.map((a) => L(a[k], a[k + 1], mv)));
    const rows = d.players.map((p, i) => ({ i, v: L(d.cum[i][k], d.cum[i][k + 1], mv), r: L(d.row[k][i], d.row[k + 1][i], mv) }))
      .map((o) => (o.i === me ? { ...o, r: Math.min(o.r, shown - 1) } : o)).filter((o) => o.r < shown - 0.4)
      .sort((a, b) => (a.i === me) - (b.i === me));
    for (const { i, v, r } of rows) {
      const M = i === me, y = top + (r + 0.5) * rh, h = Math.min(rh - 4, M ? 46 : 38), bw = L(5, 122, v / max);
      c.globalAlpha = alpha * (M || me < 0 ? 1 : 0.68);
      if (M) { box(6, y - h / 2, 378, h, 14, '#163f7e'); c.strokeStyle = '#ffd23f'; c.lineWidth = 2; c.stroke(); }
      const z = small ? 13 : 15;
      text(String(d.place[mv > 0.5 ? k + 1 : k][i]), 374, y + 5, F(900, M ? z + 2 : z - 1), M ? '#ffd23f' : '#a9cfbd');
      face(i, 335, y, Math.min(h - 2, M ? 40 : 32));
      text(d.players[i].name, 312, y + 5, F(M ? 900 : 700, M ? z + 1 : z), '#fff', 'right', 104);
      const bh = Math.min(h - 8, M ? 26 : 21);
      box(200 - bw, y - bh / 2, bw, bh, 6, M ? '#ffc21f' : COLORS[i % COLORS.length]);
      const score = fmtPts(v), sw = text(score, 193 - bw, y + 5.5, F(900, M ? z + 3 : z), '#fff');
      const add = (g.pts.find(([p]) => p === i) || [0, 0])[1];
      if (add && mv > 0.05) {
        c.globalAlpha *= 1 - sm(fr, 0.78, 1); c.direction = 'ltr';
        text(`+${fmtPts(add)}`, 187 - bw - sw, y + 5, F(900, z - 2), g.exact.includes(i) ? '#ffd23f' : '#8fd6b1');
        c.direction = 'rtl';
      }
    }
  }

  if (out > 0) {
    const e = t - t1, tall = H > 740, base = tall ? 372 : 318, ph = tall ? 1 : 0.8;
    c.globalAlpha = out;
    text(d.complete === false ? `${MONTHS[month - 1]} עד עכשיו` : `${MONTHS[month - 1]} נגמר!`, W / 2, 78, F(900, 29), '#fff', 'center');
    [[1, 95, 128, '#c4ccd8'], [0, 195, 168, '#ffd23f'], [2, 295, 100, '#d8915a']].forEach(([r, x, h, color], j) => {
      const i = d.podium[r];
      if (i == null) return;
      const u = sm(e, 0.3 + j * 0.18, 0.95 + j * 0.18), hh = h * u * ph, y = base - hh, hop = i === me && e < 9 ? Math.abs(Math.sin(e * 4)) * 6 : 0;
      c.globalAlpha = out; box(x - 45, y, 90, hh, [12, 12, 0, 0], color);
      if (hh > 34) text(String(d.place[n][i]), x, y + 32, F(900, 26), 'rgba(0,0,0,0.5)', 'center');
      face(i, x, y - 34 - hop, 60);
      if (d.place[n][i] === 1 && u > 0.9) text('👑', x, y - 60 - hop, F(400, 24), '#fff', 'center');
      c.globalAlpha = out * u;
      text(d.players[i].name, x, base + 20, F(800, 14.5), '#fff', 'center', 96);
      text(`${fmtPts(d.cum[i][n])} נק׳`, x, base + 38, F(600, 12.5), '#a9cfbd', 'center');
    });
    if (me >= 0) {
      const y0 = base + 56, gh = Math.max(96, Math.min(180, H - y0 - 184)), P = d.players.length;
      c.globalAlpha = sm(e, 1.1, 1.6);
      box(14, y0, 362, gh, 18, 'rgba(255,255,255,0.08)');
      text('הקו שלך החודש', 360, y0 + 26, F(900, 15), '#fff');
      const X = (i) => (n === 1 ? 195 : 344 - i * (304 / (n - 1))), Y = (v) => y0 + 44 + (P === 1 ? 0 : (v - 1) * ((gh - 62) / (P - 1)));
      c.lineWidth = 1;
      for (const v of [...new Set([1, P])]) { c.strokeStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.moveTo(40, Y(v)); c.lineTo(344, Y(v)); c.stroke(); text(String(v), 366, Y(v) + 4, F(700, 11), '#a9cfbd'); }
      const at = sm(e, 1.4, 3) * (n - 1); let x = X(0), y = Y(d.line[0]);
      c.strokeStyle = '#ffd23f'; c.lineWidth = 3.5; c.lineJoin = c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y);
      for (let i = 1; i < n && i < at + 1; i++) { const f = Math.min(1, at - i + 1); x = L(X(i - 1), X(i), f); y = L(Y(d.line[i - 1]), Y(d.line[i]), f); c.lineTo(x, y); }
      c.stroke(); face(me, x, y, 28);
      c.globalAlpha = sm(e, 2.8, 3.3);
      finalCards(d).forEach((q, i) => {
        const cx = 376 - i * 123 - 116, cy = y0 + gh + 12;
        box(cx, cy, 116, 62, 14, '#ffd23f');
        text(q.value, cx + 58, cy + 31, F(900, 21), '#111', 'center'); text(q.label, cx + 58, cy + 51, F(700, 12), '#4a3c00', 'center');
      });
    }
  }
  c.globalAlpha = 1;
  return { ended: t >= t1, still: t >= t1 + 9 };
}

export default function MonthRace({ race, userId, month, onClose, onSummary }) {
  const d = useMemo(() => prepareRace(race, userId), [race, userId]);
  const canvas = useRef(null);
  const clock = useRef(0);
  const paused = useRef(false);
  const [isPaused, setIsPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [run, setRun] = useState(0);
  const name = MONTHS[month - 1];
  const end = d ? INTRO + d.n * stepSeconds(d.n) + 0.6 : 0;

  useEffect(() => { if (d) reportActivity('wrapped_view', { ref: `המרוץ של ${name}` }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const el = canvas.current;
    if (!d || !el) return undefined;
    const ctx = el.getContext('2d');
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
    let H = 844, raf = 0, last = 0, done = false, dirty = true;
    const size = () => {
      const r = el.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      if (!r.width) return;
      el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr);
      const k = el.width / W; H = el.height / k; ctx.setTransform(k, 0, 0, k, 0, 0); dirty = true;
    };
    const imgs = d.players.map((p) => { const a = getAvatar(p.avatar); if (!a) return null; const im = new Image(); im.onload = () => { dirty = true; }; im.src = avatarUrl(a.id); return im; });
    const calm = reducedMotion();
    clock.current = calm ? end + OUTRO : 0;
    size();
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (!paused.current && !calm) clock.current += dt;
      if ((paused.current || calm || done) && !dirty) return; // המסך עומד - לא מציירים סתם
      dirty = false;
      const s = drawRace(ctx, H, d, imgs, font, month, clock.current);
      if (s.ended) setEnded(true);
      done = s.still;
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, [d, run, month, end]);

  if (!d) return null;
  const toggle = () => { if (ended) return; paused.current = !paused.current; setIsPaused(paused.current); };
  const unpause = () => { paused.current = false; setIsPaused(false); };
  const again = () => { unpause(); setEnded(false); setRun((x) => x + 1); };
  const skip = () => { unpause(); clock.current = Math.max(clock.current, end); };
  const round = { position: 'absolute', zIndex: 3, border: 'none', background: 'rgba(0,0,0,0.3)', color: '#fff', width: 38, height: 38, borderRadius: '50%', fontSize: '1.05rem', cursor: 'pointer' };
  const btn = { flex: 1, minHeight: 46, borderRadius: 14, fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit' };
  const ghost = { ...btn, border: '1px solid rgba(255,255,255,0.5)', background: 'rgba(0,0,0,0.18)', color: '#fff' };
  const solid = { ...btn, border: 'none', background: '#fff', color: '#111' };
  const winners = d.players.filter((_, i) => d.place[d.n][i] === 1).map((p) => p.name).join(', ');
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`המרוץ של ${name}`} data-no-swipe="" dir="rtl"
      style={{ position: 'fixed', inset: 0, zIndex: 11500, background: '#071d16', display: 'flex', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: '100%', maxWidth: 480, height: '100%', paddingTop: 'env(safe-area-inset-top, 0px)', boxSizing: 'border-box', overflow: 'hidden' }}>
        <canvas ref={canvas} role="img" onClick={toggle}
          aria-label={`${d.complete === false ? 'מוביל עכשיו' : 'סיום החודש'}: ${winners} במקום הראשון${d.me >= 0 ? `. המקום שלך: ${d.line[d.n - 1]} מתוך ${d.players.length}` : ''}`}
          style={{ display: 'block', width: '100%', height: '100%', touchAction: 'manipulation' }} />
        <button type="button" onClick={onClose} aria-label="סגור" style={{ ...round, right: 'auto', left: 'auto', insetInlineStart: 8, top: 'calc(8px + env(safe-area-inset-top, 0px))', transform: 'none' }}>✕</button>
        {isPaused && <div aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}><span style={{ background: 'rgba(0,0,0,0.6)', color: '#fff', borderRadius: 999, padding: '0.8rem 1.4rem', fontWeight: 900 }}>▶ להמשיך</span></div>}
        <div style={{ position: 'absolute', left: 14, right: 14, bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', display: 'flex', gap: '0.5rem', zIndex: 3 }}>
          {ended
            ? <><button type="button" onClick={again} style={onSummary ? ghost : solid}>▶ לראות שוב</button>{onSummary && <button type="button" onClick={onSummary} style={solid}>לסיכום שלי ←</button>}</>
            : <button type="button" onClick={skip} style={{ ...ghost, flex: '0 0 auto', marginInlineStart: 'auto', padding: '0 1rem', minHeight: 40 }}>לסוף ⏭</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}
