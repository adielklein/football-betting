import React, { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../services/motion';

// איסטר אג: נגיעות בסמל הקבוצה שבכותרת מחממות אותו. הוא מאדים, רועד ויוצא
// ממנו אדים, ובנגיעה השביעית הוא קופץ מהכותרת. אם גולי נראה בכרטיס
// ההתקדמות (GoliHome) - המטבע עף אליו, גולי תופס ("אאוץ', חם") ומחזיר
// אותו. בטבלה הוא נוחת על השורה שלך, ובשאר המסכים - פינבול או זיקוקים
// לסירוגין. מתקרר לבד אם מפסיקים לגעת.
export const COIN_TAPS = 7;
const COOL_AFTER = 800;
const COOL_STEP = 0.06;

export const themeIcon = () => {
  const cs = getComputedStyle(document.documentElement);
  const img = cs.getPropertyValue('--theme-icon-image').trim();
  const emoji = cs.getPropertyValue('--theme-icon').trim().replace(/^["']|["']$/g, '');
  return { img: img && img !== 'none' ? img : '', emoji };
};

// סדר הטריקים כשאין גולי במסך: פינבול, זיקוקים, פינבול...
let trick = 0;
const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const teamColors = () => {
  const cs = getComputedStyle(document.documentElement);
  return ['--theme-primary', '--theme-secondary', '--theme-accent']
    .map((v) => cs.getPropertyValue(v).trim()).filter(Boolean).concat(['#ffd54a', '#ffffff']);
};

// רעיון 2 (טבלה): המטבע עף לשורה שלך, השורה קופצת ומבהיקה, והמטבע חוזר
const landOnRow = (coin, from, size, row, end) => {
  const r0 = row.getBoundingClientRect();
  const off = r0.top < 90 || r0.bottom > window.innerHeight - 90;
  if (off) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  // קודם קופץ מהכותרת למעלה ומרחף, ובינתיים הדף גולל לשורה
  const HOP = 'translate(0px, -46px) rotate(300deg) scale(1.1)';
  const hop = coin.animate([
    { transform: 'translate(0,0) rotate(0) scale(1)' },
    { transform: HOP }
  ], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1.2)', fill: 'forwards' });
  const hopDone = new Promise((res) => { hop.onfinish = res; });
  // מכוונים רק אחרי שהגלילה נעצרה. קודם זה כוון אחרי 450ms קבועים, כשהגלילה
  // עוד זזה - השורה המשיכה לעלות והמטבע נחת מתחתיה
  const whenStill = (go0) => {
    const go = () => hopDone.then(go0);
    if (!off) { go(); return; }
    let last = null, still = 0;
    const t0 = performance.now();
    const tick = () => {
      const top = row.getBoundingClientRect().top;
      still = last !== null && Math.abs(top - last) < 0.5 ? still + 1 : 0;
      last = top;
      if (still >= 4 || performance.now() - t0 > 1500) go(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  whenStill(() => {
    const r = row.getBoundingClientRect();
    const a = center(from);
    // נוחת בצד של השורה שבו אין ניקוד (צד שמאל הוא הניקוד ב-RTL)
    const dx = r.left + r.width * 0.5 - a.x, dy = r.top + r.height / 2 - a.y;
    const there = `translate(${dx}px, ${dy}px) rotate(720deg) scale(.55)`;
    hop.cancel();
    coin.animate([
      { transform: HOP },
      { transform: `translate(${dx * 0.5}px, ${Math.min(dy * 0.5, dy - 80, -60)}px) rotate(540deg) scale(1)`, offset: 0.4 },
      { transform: there }
    ], { duration: 800, easing: 'ease-in', fill: 'forwards' }).onfinish = () => {
      row.animate([
        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,200,0,0)' },
        { transform: 'scale(1.06) translateY(-4px)', boxShadow: '0 0 0 4px var(--theme-accent, #ffd54a), 0 0 26px 6px var(--theme-accent, #ffd54a)', offset: 0.3 },
        { transform: 'scale(.98)', offset: 0.55 },
        { transform: 'scale(1.02)', boxShadow: '0 0 0 3px var(--theme-accent, #ffd54a), 0 0 18px 4px var(--theme-accent, #ffd54a)', offset: 0.75 },
        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(255,200,0,0)' }
      ], { duration: 1100, easing: 'ease-out' });
      sparks(center(r), 14, 70);
      coin.animate([{ transform: there }, { transform: `translate(${dx}px, ${dy - 26}px) rotate(900deg) scale(.6)` }, { transform: there }],
        { duration: 500, easing: 'ease-out', fill: 'forwards' }).onfinish = () => {
        setTimeout(() => {
          coin.animate([
            { transform: there },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) rotate(1080deg) scale(.85)`, offset: 0.5 },
            { transform: 'translate(0,0) rotate(1440deg) scale(1)', filter: 'none' }
          ], { duration: 800, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => { coin.remove(); end(); };
        }, 500);
      };
    };
  });
};

// רעיון 4: פינבול - המטבע נזרק, מקפץ בין קצוות המסך ומאט, ואז חוזר לכותרת
const pinball = (coin, from, size, end) => {
  const W = window.innerWidth, H = window.innerHeight;
  const a = center(from);
  let x = a.x, y = a.y, vx = (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 4), vy = 13;
  let rot = 0, t = 0, bounces = 0;
  const r = size / 2;
  const step = () => {
    t++;
    x += vx; y += vy; vy += 0.35; rot += vx * 4;
    if (x < r) { x = r; vx = -vx * 0.92; bounces++; }
    if (x > W - r) { x = W - r; vx = -vx * 0.92; bounces++; }
    if (y > H - r - 70) { y = H - r - 70; vy = -Math.abs(vy) * 0.86; bounces++; sparks({ x, y: y + r }, 6, 30); }
    if (y < r + 20) { y = r + 20; vy = Math.abs(vy); bounces++; }
    coin.style.transform = `translate(${x - a.x}px, ${y - a.y}px) rotate(${rot}deg)`;
    if (bounces < 9 && t < 260) { requestAnimationFrame(step); return; }
    const last = coin.style.transform;
    coin.animate([{ transform: last }, { transform: 'translate(0,0) rotate(0) scale(1)', filter: 'none' }],
      { duration: 700, easing: 'cubic-bezier(.3,1.4,.6,1)', fill: 'forwards' }).onfinish = () => { coin.remove(); end(); };
  };
  requestAnimationFrame(step);
};

// רעיון 5: זיקוקים - המטבע עולה, מתפוצץ לניצוצות בצבעי הקבוצה ונבנה מחדש בכותרת
const fireworks = (coin, from, size, end) => {
  const a = center(from);
  const up = Math.min(window.innerHeight * 0.32, 260);
  coin.animate([
    { transform: 'translate(0,0) scale(1) rotate(0)' },
    { transform: `translate(0, ${up}px) scale(.7) rotate(540deg)` }
  ], { duration: 650, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = () => {
    coin.style.visibility = 'hidden';
    const burst = { x: a.x, y: a.y + up };
    sparks(burst, 34, 150, true);
    setTimeout(() => sparks({ x: burst.x - 70, y: burst.y + 50 }, 20, 90, true), 280);
    setTimeout(() => sparks({ x: burst.x + 70, y: burst.y + 30 }, 20, 90, true), 520);
    setTimeout(() => {
      coin.style.visibility = 'visible';
      coin.animate([
        { transform: 'translate(0,0) scale(0) rotate(-180deg)', opacity: 0 },
        { transform: 'translate(0,0) scale(1.25) rotate(20deg)', opacity: 1, offset: 0.7 },
        { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1, filter: 'none' }
      ], { duration: 600, easing: 'ease-out', fill: 'forwards' }).onfinish = () => { coin.remove(); end(); };
    }, 1300);
  };
};

// ניצוצות: נקודות צבעוניות שעפות לכל הכיוונים ונופלות. big - עם שובל
const sparks = (at, n, dist, big = false) => {
  const colors = teamColors();
  for (let i = 0; i < n; i++) {
    const d = document.createElement('div');
    const s = big ? 5 + Math.random() * 4 : 3 + Math.random() * 3;
    const c = colors[i % colors.length];
    Object.assign(d.style, {
      position: 'fixed', zIndex: 10401, pointerEvents: 'none', left: `${at.x - s / 2}px`, top: `${at.y - s / 2}px`,
      width: `${s}px`, height: `${s}px`, borderRadius: '50%', background: c,
      boxShadow: big ? `0 0 6px 2px ${c}` : 'none'
    });
    document.body.appendChild(d);
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const r = dist * (0.6 + Math.random() * 0.5);
    const tx = Math.cos(ang) * r, ty = Math.sin(ang) * r;
    d.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${tx}px, ${ty}px) scale(.9)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${tx * 1.1}px, ${ty * 1.1 + (big ? 40 : 18)}px) scale(.3)`, opacity: 0 }
    ], { duration: big ? 1100 : 650, easing: 'cubic-bezier(.1,.7,.4,1)' }).onfinish = () => d.remove();
  }
};

export default function HotCoin({ onHeat }) {
  const [heat, setHeat] = useState(0);
  const [puffs, setPuffs] = useState([]);
  const lastTap = useRef(0);
  const busy = useRef(false);

  useEffect(() => { onHeat(heat, busy.current); }, [heat]); // eslint-disable-line react-hooks/exhaustive-deps

  // מתקרר לאט כשמפסיקים
  useEffect(() => {
    if (heat <= 0 || busy.current) return undefined;
    const t = setInterval(() => {
      if (Date.now() - lastTap.current > COOL_AFTER) setHeat((h) => Math.max(0, h - COOL_STEP));
    }, 250);
    return () => clearInterval(t);
  }, [heat > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const puff = () => {
    const id = Date.now() + Math.random();
    setPuffs((p) => [...p.slice(-5), { id, px: `${Math.round(Math.random() * 24 - 12)}px` }]);
    setTimeout(() => setPuffs((p) => p.filter((x) => x.id !== id)), 1000);
  };

  const done = () => { busy.current = false; onHeat(0, false); setHeat(0); };

  const launch = () => {
    busy.current = true;
    const crest = document.querySelector('.header-crest');
    if (!crest || reducedMotion()) { puff(); setTimeout(done, 600); return; }
    const from = crest.getBoundingClientRect();
    const detail = {};
    window.dispatchEvent(new CustomEvent('goli-coin', { detail }));

    const size = Math.min(64, from.width || 64);
    const { img, emoji } = themeIcon();
    const coin = document.createElement('div');
    Object.assign(coin.style, {
      position: 'fixed', zIndex: 10400, pointerEvents: 'none', width: `${size}px`, height: `${size}px`,
      left: `${from.left + from.width / 2 - size / 2}px`, top: `${from.top + from.height / 2 - size / 2}px`,
      backgroundImage: img, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: `${size * 0.7}px`, lineHeight: 1,
      filter: 'sepia(1) saturate(4) hue-rotate(-25deg) brightness(1.2) drop-shadow(0 0 8px rgba(255,90,0,.9))'
    });
    if (!img) coin.textContent = emoji || '⚽';
    onHeat(0, true);
    document.body.appendChild(coin);

    const target = detail.target;
    if (!target) {
      // אין גולי במסך: בטבלה המטבע נוחת על השורה שלך, ובשאר המסכים - לסירוגין
      // פינבול בין קצוות המסך או זיקוקים בצבעי הקבוצה
      const me = document.querySelector('[data-me-row]');
      if (me && me.getClientRects().length) { landOnRow(coin, from, size, me, () => { puff(); done(); }); return; }
      const fx = (trick++ % 2 === 0) ? pinball : fireworks;
      fx(coin, from, size, () => { puff(); done(); });
      return;
    }
    // לאן: בין הידיים של גולי (GoliHome נותן נקודה וגודל), אחרת למרכז שלו.
    // שני שלבים: קודם קשת למעלה, ורק אז מכוונים לידיים - לפי איפה שגולי
    // נמצא באותו רגע (הוא יכול לזוז קצת כשהבועה שלו מתחלפת, או אם גוללים)
    const aim = () => {
      const to = target.getBoundingClientRect();
      const pt = detail.point ? detail.point() : { x: to.left + to.width / 2, y: to.top + to.height * 0.4, size: size * 0.45 };
      return { dx: pt.x - (from.left + from.width / 2), dy: pt.y - (from.top + from.height / 2), s: pt.size / size };
    };
    const a0 = aim();
    const mx = a0.dx * 0.4, my = -36;
    const mid = `translate(${mx}px, ${my}px) rotate(300deg) scale(1)`;
    let dx = a0.dx, dy = a0.dy, there = '';
    // שלב 2 מכוון לידיים בכל מסגרת מחדש (ולא פעם אחת בתחילת המעוף): אם גולי
    // זז בדרך - הבועה שלו התחלפה, הכרטיס גדל או שגללו - המטבע עדיין נוחת
    // בין הידיים. קודם זה כוון פעם אחת, ולפעמים נחת לידן
    const up = coin.animate([{ transform: 'translate(0, 0) rotate(0) scale(1)' }, { transform: mid }],
      { duration: 380, easing: 'ease-out', fill: 'forwards' });
    up.onfinish = () => {
      up.cancel();
      coin.style.transform = mid;
      const t0 = performance.now(), D = 520;
      const step = (now) => {
        const t = Math.min(1, (now - t0) / D);
        const p = t * t * (1.6 - 0.6 * t); // מאיץ לקראת הידיים
        const a = aim();
        dx = a.dx; dy = a.dy;
        coin.style.transform = `translate(${mx + (a.dx - mx) * p}px, ${my + (a.dy - my) * p}px) rotate(${300 + 420 * p}deg) scale(${1 + (a.s - 1) * p})`;
        if (t < 1) { requestAnimationFrame(step); return; }
        there = `translate(${a.dx}px, ${a.dy}px) rotate(720deg) scale(${a.s})`;
        catchIt();
      };
      requestAnimationFrame(step);
    };
    const catchIt = () => {
      // גולי מחזיק עכשיו מטבע משלו בין הידיים (GoliHome) - המעופף מוסתר
      // עד שהוא זורק אותו בחזרה
      if (detail.onCatch) { coin.style.visibility = 'hidden'; detail.onCatch(); }
      setTimeout(() => {
        // זורק מאיפה שגולי נמצא עכשיו
        const a = aim();
        dx = a.dx; dy = a.dy;
        there = `translate(${dx}px, ${dy}px) rotate(720deg) scale(${a.s})`;
        coin.style.visibility = 'visible';
        if (detail.onThrow) detail.onThrow();
        const back = coin.animate([
          { transform: there },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) rotate(1080deg) scale(.8)`, offset: 0.5 },
          { transform: 'translate(0, 0) rotate(1440deg) scale(1)', filter: 'none' }
        ], { duration: 800, easing: 'ease-in-out', fill: 'forwards' });
        back.onfinish = () => { coin.remove(); done(); };
      }, 1300);
    };
  };

  const onTap = () => {
    if (busy.current) return;
    lastTap.current = Date.now();
    const next = Math.min(1, heat + 1 / COIN_TAPS + 1e-9);
    setHeat(next);
    if (next > 0.35) puff();
    if (next >= 0.999) launch();
  };

  return (
    <button type="button" className="hot-coin" onClick={onTap} tabIndex={-1} aria-hidden="true">
      {puffs.map((p) => <span key={p.id} className="hot-coin__puff" style={{ '--px': p.px }} />)}
    </button>
  );
}
