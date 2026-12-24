import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import readyImg from '../assets/goli/ready.webp';
import strainImg from '../assets/goli/strain.webp';
import caughtImg from '../assets/goli/caught.webp';
import idleImg from '../assets/goli/idle.webp';
import celebrateImg from '../assets/goli/celebrate.webp';
import { createThread, stepThread, traceThread, rubber } from '../services/pullThread';
import { reducedMotion } from '../services/motion';

// משיכה למטה לרענון, עם גולי.
//
// מתחת לכותרת מתוח חוט לכל רוחב המסך, וגולי תלוי עליו בשתי ידיים. מושכים את
// הדף למטה - בהתחלה רק מתגלים החוט וגולי, ומשלב מסוים הדף גורר את גולי
// איתו והחוט נמתח לצורת V, מתדק, רועד ומתחיל לזהור. בנקודת הרענון החוט
// נקרע: שני החצאים נרתעים ליתדות, גולי מאבד אחיזה ונוחת על הדף, והרענון
// מתחיל מיד. בזמן הטעינה גולי מתגלגל מצד לצד, ובסיום קופץ החוצה בשמחה.
// מי שעוזב לפני נקודת הרענון - החוט מחזיר את גולי למעלה ושום דבר לא קורה.
//
// הרענון עצמו שקט (onRefresh): הנתונים נטענים מחדש במקום, בלי לטעון את הדף.

// מיקום הכדור בכל תמונה, כמו ב-GoliSprite.js, כדי שיישאר באותו גודל ומקום
const SPRITES = {
  ready: { src: readyImg, w: 334, cx: 170, cy: 138, r: 100 },
  strain: { src: strainImg, w: 334, cx: 170, cy: 138, r: 100 },
  caught: { src: caughtImg, w: 214, cx: 108, cy: 115, r: 101 },
  idle: { src: idleImg, w: 290, cx: 144, cy: 144, r: 146 },
  cel: { src: celebrateImg, w: 286, cx: 142, cy: 142, r: 144 },
};
const D = 48;                   // קוטר הכדור
const SC = D / 200;             // קנה המידה של תמונות הידיים (רדיוס 100)
const GRIP = (138 - 28) * SC;   // מהידיים למרכז הכדור
const HAND = 127 * SC;          // חצי המרחק בין הידיים
const Y_OFF = 20;               // החוט - מתחת לראש התוכן
const PEG = 3;
const SNAP = 140;               // כמה למשוך עד שהחוט נקרע (אחרי ההתנגדות)
const STRETCH_FROM = 30;       // מאיזו משיכה החוט מתחיל להימתח
const LOAD = 74;                // הרווח שנשאר פתוח בזמן הטעינה
const MIN_LOADING = 900;        // מהשחרור: שגולי יספיק לנחות ולהתגלגל גם ברענון מהיר

const modalOpen = () => !!document.querySelector('[aria-modal="true"]');
// מגע בתוך חלון שצף מעל המסך (גיליון "נתונים", יומן וכו'): שכבה קבועה עם
// z-index גבוה. גם חלון שלא סומן aria-modal לא יפעיל ריענון של המסך שמתחתיו
const inOverlay = (el) => {
  for (let n = el; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
    const cs = window.getComputedStyle(n);
    if (cs.position === 'fixed' && (parseInt(cs.zIndex, 10) || 0) >= 1000) return true;
  }
  return false;
};
const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;

export default function GoliPullRefresh({ contentRef, onRefresh, enabled = true }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const goliRef = useRef(null);
  const labelRef = useRef(null);
  const imgRefs = useRef({});
  const statusRef = useRef(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const goli = goliRef.current;
    const label = labelRef.current;
    if (!root || !canvas || !goli || !label) return undefined;
    const ctx = canvas.getContext('2d');
    const calm = reducedMotion();
    let W = 0; let H = 0;
    let raf = 0;
    // כל המצב של המשיכה הנוכחית
    let s = null;
    let face = null;

    const setFace = (name) => {
      if (face === name) return;
      face = name;
      Object.entries(imgRefs.current).forEach(([k, el]) => { if (el) el.style.display = k === name ? 'block' : 'none'; });
    };
    const setPull = (v) => {
      s.pull = v;
      const el = contentRef.current;
      if (el) el.style.transform = v > 0.5 ? `translate3d(0,${v}px,0)` : '';
    };
    const say = (text) => { if (statusRef.current) statusRef.current.textContent = text; };

    const start = (top0) => {
      W = window.innerWidth; H = window.innerHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const y0 = top0 + Y_OFF;
      const thread = createThread({ x1: PEG, x2: W - PEG, y: y0 });
      const n = thread.p.length;
      thread.p[0].pin = { x: PEG, y: y0 };
      thread.p[n - 1].pin = { x: W - PEG, y: y0 };
      const at = (x) => Math.round(((x - PEG) / (W - 2 * PEG)) * (n - 1));
      s = {
        phase: 'pull', top0, y0, thread, iL: at(W / 2 - HAND), iR: at(W / 2 + HAND),
        pull: 0, target: 0, gx: W / 2, gy: y0 + 10, rot: 0, glow: 0,
        ball: null, snapAt: 0, releasedAt: 0, refreshed: false, doneAt: 0,
      };
      setFace('ready');
      // השכבה צמודה לדף ולא למסך (position: absolute בתוך body): מי שגולל
      // בזמן הטעינה - גולי, החוט והתווית נגללים יחד עם הדף
      root.style.height = `${H}px`;
      root.style.display = 'block';
      goli.style.opacity = '1';
      label.style.opacity = '0';
      if (!raf) raf = requestAnimationFrame(frame);
    };

    const reset = () => {
      if (s) setPull(0);
      s = null;
      cancelAnimationFrame(raf); raf = 0;
      root.style.display = 'none';
      ctx.clearRect(0, 0, W, H);
    };

    // ניצוצות קטנים במקום הקריעה ובקפיצה של הסוף
    const sparks = (x, y, count, dist) => {
      if (calm) return;
      for (let i = 0; i < count; i += 1) {
        const d = document.createElement('span');
        d.className = 'ptr-spark';
        d.style.left = `${x}px`; d.style.top = `${y}px`;
        root.appendChild(d);
        const a = Math.random() * Math.PI * 2; const r = dist * (0.6 + Math.random() * 0.6);
        const anim = d.animate([
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) scale(.3)`, opacity: 0 },
        ], { duration: 500, easing: 'ease-out' });
        anim.onfinish = () => d.remove();
      }
    };

    const snap = () => {
      const t = s.thread;
      // נקרע ליד היד השמאלית. הידיים משתחררות, והחוט - שהיה מתוח - נרתע לבד
      t.cut = Math.max(1, s.iL - 2);
      for (let i = s.iL; i <= s.iR; i += 1) t.p[i].pin = null;
      const cp = t.p[t.cut];
      sparks(cp.x, cp.y, 10, 28);
      s.ball = { x: s.gx, y: s.gy + GRIP, vy: -4, vr: -9, r: s.rot, land: 0 };
      s.glow = 0;
      s.phase = 'snapped';
      s.snapAt = performance.now();
      setFace('caught');
      say('מרענן...');
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* לא חשוב */ }
      Promise.resolve()
        .then(() => onRefreshRef.current && onRefreshRef.current())
        .catch(() => {})
        .then(() => { if (s) s.refreshed = true; });
    };

    function frame(now) {
      raf = 0;
      if (!s) return;
      const t = s.thread;
      const ease = (to, k) => setPull(s.pull + (to - s.pull) * k);

      if (s.phase === 'pull') {
        setPull(s.target);
        // החוט נמתח ברצף עם האצבע: מתחיל בעדינות כבר בתחילת המשיכה ומאיץ
        // (ריבועי - בלי קפיצה), כך שבנקודת הקריעה תחתית הכדור נוגעת בדיוק
        // בראש התוכן. מעקב כמעט ישיר, רק החלקה קלה בין אירועי מגע
        const rest = s.y0 + 10;
        const full = s.top0 + SNAP - GRIP - D / 2 - 2 - rest;
        const k = Math.min(1, Math.max(0, (s.pull - STRETCH_FROM) / (SNAP - STRETCH_FROM)));
        const want = rest + full * k * k;
        s.gy += (want - s.gy) * 0.55;
        const st = Math.min(1, Math.max(0, (s.gy - rest) / full));
        s.glow = Math.max(0, st - 0.55) * 1.6;
        s.rot = Math.sin(now / 650) * 3 * (1 - st) + (calm ? 0 : Math.sin(now / 23) * st * st * 2.5);
        s.gx = W / 2 + (calm ? 0 : Math.sin(now / 31) * st * st * 1.5);
        setFace(st > 0.35 ? 'strain' : 'ready');
        if (s.target >= SNAP) snap();
      } else if (s.phase === 'back') {
        // עזבו לפני הנקודה: החוט מחזיר את גולי, והדף חוזר למקום
        ease(0, 0.2);
        s.gy += (s.y0 + 10 - s.gy) * 0.2;
        s.rot *= 0.85; s.glow *= 0.8;
        if (s.pull < 1) { reset(); return; }
      } else if (s.phase === 'snapped') {
        setPull(Math.max(s.target, LOAD));
      } else if (s.phase === 'loading') {
        ease(LOAD, 0.14);
        if (s.ball && s.ball.land && now - s.ball.land > 250) setFace('idle');
        if (s.refreshed && now - s.releasedAt > MIN_LOADING && s.ball && s.ball.land) {
          s.phase = 'done'; s.doneAt = now;
          setFace('cel');
          sparks(s.ball.x, s.ball.y, 12, 42);
          s.ball.vy = -11; s.ball.vr = 12; s.ball.land = 0; s.ball.flying = true;
          say('עודכן');
        }
      } else if (s.phase === 'done') {
        const u = Math.min(1, (now - s.doneAt) / 520);
        setPull(LOAD * (1 - u) * (1 - u));
        goli.style.opacity = String(Math.max(0, 1 - (now - s.doneAt) / 700));
        if (u >= 1 && (!s.ball || s.ball.y < -D || now - s.doneAt > 700)) { reset(); return; }
        if (now - s.doneAt > 1200) { reset(); return; }
      }

      // החוט: הידיים מחזיקות אותו כל עוד לא נקרע
      if (s.phase === 'pull' || s.phase === 'back') {
        const a = (s.rot * Math.PI) / 180; const ca = Math.cos(a); const sa = Math.sin(a);
        for (let i = s.iL; i <= s.iR; i += 1) {
          const k = ((i - s.iL) / (s.iR - s.iL)) * 2 - 1;
          t.p[i].pin = { x: s.gx + k * HAND * ca, y: s.gy + k * HAND * sa };
        }
      }
      stepThread(t);

      // גולי: תלוי (סיבוב סביב הידיים), או חופשי אחרי הקריעה
      const b = s.ball;
      if (b) {
        b.vy += b.flying ? 0.12 : 0.6; b.y += b.vy; b.r += b.vr;
        const floor = s.top0 + s.pull - D / 2 - 1;
        if (!b.flying && b.y > floor) {
          b.y = floor;
          if (b.vy > 2) { b.vy *= -0.32; b.vr *= 0.4; b.land = now; } else { b.vy = 0; b.vr *= 0.8; if (!b.land) b.land = now; }
        }
        if (b.land && !b.flying) {
          // נחת: מתיישב זקוף (הסיבוב הקרוב), ובזמן ההמתנה מתגלגל מצד לצד
          if (b.base === undefined) b.base = Math.round(b.r / 360) * 360;
          b.vr = 0;
          let rock = 0;
          if (s.phase === 'loading' && !calm && now - b.land > 300) {
            const p = (now - b.land - 300) / 600;
            rock = Math.sin(p * Math.PI * 2) * 22;
            b.x += (W / 2 + Math.sin(p * Math.PI * 2) * 10 - b.x) * 0.2;
          }
          b.r += (b.base + rock - b.r) * 0.25;
        }
        const sq = b.land && !b.flying ? Math.max(0, 1 - (now - b.land) / 220) : 0;
        goli.style.transformOrigin = '0 0';
        goli.style.transform = `translate(${b.x}px,${b.y}px) rotate(${b.r}deg) scale(${1 + 0.16 * sq},${1 - 0.16 * sq})`;
      } else {
        goli.style.transformOrigin = `0 ${-GRIP}px`;
        goli.style.transform = `translate(${s.gx}px,${s.gy + GRIP}px) rotate(${s.rot}deg)`;
      }

      // תווית ליד גולי: "מרענן..." בזמן הטעינה, "עודכן!" כשהוא קופץ החוצה
      if (b && s.phase !== 'pull' && s.phase !== 'back') {
        const text = s.phase === 'done' ? 'עודכן!' : 'מרענן...';
        if (label.textContent !== text) label.textContent = text;
        const show = s.phase === 'done' ? Math.max(0, 1 - (now - s.doneAt) / 600) : (b.land ? 1 : 0);
        label.style.opacity = String(show);
        const ly = s.phase === 'done' ? s.top0 + s.pull - D / 2 - 1 : b.y;
        label.style.transform = `translate(${W / 2 + D / 2 + 14}px,${ly}px) translateY(-50%)`;
      } else label.style.opacity = '0';

      // רואים רק את מה שנחשף בין הכותרת לתוכן שירד. בסוף - גם מעל, כשגולי קופץ החוצה
      const top = s.phase === 'done' ? 0 : s.top0;
      root.style.clipPath = `inset(${top}px 0 ${Math.max(0, H - (s.top0 + s.pull))}px 0)`;

      ctx.clearRect(0, 0, W, H);
      const fade = s.phase === 'done' ? Math.max(0, 1 - (now - s.doneAt) / 350) : 1;
      ctx.globalAlpha = fade;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (s.glow > 0) {
        ctx.save();
        ctx.shadowColor = `rgba(253,224,71,${s.glow})`; ctx.shadowBlur = 10 * s.glow;
        traceThread(ctx, t); ctx.strokeStyle = `rgba(253,224,71,${s.glow * 0.7})`; ctx.lineWidth = 3.4; ctx.stroke();
        ctx.restore();
      }
      const thin = s.phase === 'pull' ? Math.min(1, s.glow) * 0.6 : 0;
      traceThread(ctx, t); ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 2.8 - thin; ctx.stroke();
      traceThread(ctx, t); ctx.strokeStyle = '#fffdf5'; ctx.lineWidth = 1.6 - thin; ctx.stroke();
      ctx.fillStyle = '#f5e6c8'; ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1;
      [PEG, W - PEG].forEach((x) => { ctx.beginPath(); ctx.arc(x, s.y0, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(frame);
    }

    // ── מגע ────────────────────────────────────────────────
    // האזנה לתנועה ולסיום על האלמנט שהאצבע נגעה בו, ולא על המסמך: אירועי
    // מגע ממשיכים ללכת לאלמנט שבו התחילו גם אם הוא הוסר מהדף בינתיים (למשל
    // ספרה בשעון הספירה לאחור שמתחלפת כל שנייה), ואז הם כבר לא מגיעים למסמך
    let track = null;
    const detach = () => {
      if (!track) return;
      track.el.removeEventListener('touchmove', onMove);
      track.el.removeEventListener('touchend', onEnd);
      track.el.removeEventListener('touchcancel', onEnd);
      track = null;
    };
    function onStart(e) {
      detach();
      if (s || !enabledRef.current || e.touches.length !== 1 || !atTop() || modalOpen()) return;
      if (e.target.closest && e.target.closest('[data-no-ptr]')) return;
      if (inOverlay(e.target)) return;
      const tch = e.touches[0];
      track = { x: tch.clientX, y: tch.clientY, pulling: false, el: e.target };
      track.el.addEventListener('touchmove', onMove, { passive: false });
      track.el.addEventListener('touchend', onEnd, { passive: true });
      track.el.addEventListener('touchcancel', onEnd, { passive: true });
    }
    function onMove(e) {
      if (!track) return;
      const tch = e.touches[0];
      const dx = tch.clientX - track.x; const dy = tch.clientY - track.y;
      if (!track.pulling) {
        // תנועה ראשונה למטה בראש הדף: תופסים אותה מיד, אחרת הדפדפן מתחיל גלילה משלו
        if (dy > 0 && dy >= Math.abs(dx) && e.cancelable && atTop()) e.preventDefault();
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // רק משיכה אנכית למטה, מראש הדף
        if (dy <= 0 || dy < Math.abs(dx) * 1.2 || !atTop()) { detach(); return; }
        const el = contentRef.current;
        if (!el) { detach(); return; }
        track.pulling = true;
        track.y = tch.clientY;
        start(el.getBoundingClientRect().top + (window.scrollY || 0));
      }
      if (e.cancelable) e.preventDefault();
      if (s && (s.phase === 'pull' || s.phase === 'snapped')) s.target = rubber(tch.clientY - track.y);
    }
    function onEnd() {
      if (!track) return;
      detach();
      if (!s) return;
      if (s.phase === 'pull') s.phase = 'back';
      else if (s.phase === 'snapped') { s.phase = 'loading'; s.releasedAt = performance.now(); }
      if (!raf) raf = requestAnimationFrame(frame);
    }

    document.addEventListener('touchstart', onStart, { passive: true });
    // משיכה-לרענון של הדפדפן (טעינה מחדש של כל הדף) מוחלפת בזו
    const html = document.documentElement;
    const prevOverscroll = html.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = 'contain';
    return () => {
      document.removeEventListener('touchstart', onStart);
      detach();
      html.style.overscrollBehaviorY = prevOverscroll;
      cancelAnimationFrame(raf);
      const el = contentRef.current;
      if (el) el.style.transform = '';
    };
  }, [contentRef]);

  return createPortal(
    <>
    <div ref={rootRef} className="ptr" aria-hidden="true" style={{ display: 'none' }}>
      <canvas ref={canvasRef} className="ptr__canvas" aria-hidden="true" />
      <div ref={labelRef} className="ptr__label" />
      <div ref={goliRef} className="ptr__goli" aria-hidden="true">
        {Object.entries(SPRITES).map(([k, sp]) => {
          const sc = D / (2 * sp.r);
          return (
            <img key={k} ref={(el) => { imgRefs.current[k] = el; }} src={sp.src} alt="" draggable="false"
              style={{ display: 'none', position: 'absolute', width: sp.w * sc, left: -sp.cx * sc, top: -sp.cy * sc }} />
          );
        })}
      </div>
    </div>
    <div ref={statusRef} role="status" className="sr-only" />
    </>,
    document.body
  );
}
