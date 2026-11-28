import React, { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../../services/motion';

// איסטר אג: נגיעות בסמל הקבוצה שבכותרת מחממות אותו. הוא מאדים, רועד ויוצא
// ממנו אדים, ובנגיעה השביעית הוא קופץ מהכותרת. אם גולי נראה בכרטיס
// ההתקדמות (GoliHome) - המטבע עף אליו, גולי תופס ("אאוץ', חם") ומחזיר
// אותו. אחרת המטבע רק קופץ ונוחת בחזרה. מתקרר לבד אם מפסיקים לגעת.
export const COIN_TAPS = 7;
const COOL_AFTER = 800;
const COOL_STEP = 0.06;

export const themeIcon = () => {
  const cs = getComputedStyle(document.documentElement);
  const img = cs.getPropertyValue('--theme-icon-image').trim();
  const emoji = cs.getPropertyValue('--theme-icon').trim().replace(/^["']|["']$/g, '');
  return { img: img && img !== 'none' ? img : '', emoji };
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
      // אף אחד לא תופס: קופץ ונוחת בחזרה
      const hop = coin.animate([
        { transform: 'translateY(0) rotate(0)' },
        { transform: 'translateY(-46px) rotate(360deg)', offset: 0.5 },
        { transform: 'translateY(0) rotate(720deg)' }
      ], { duration: 850, easing: 'ease-in-out' });
      hop.onfinish = () => { coin.remove(); puff(); done(); };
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
    const mid = `translate(${a0.dx * 0.4}px, -36px) rotate(300deg) scale(1)`;
    let dx = a0.dx, dy = a0.dy, there = '';
    const fly = { onfinish: null };
    coin.animate([{ transform: 'translate(0, 0) rotate(0) scale(1)' }, { transform: mid }],
      { duration: 380, easing: 'ease-out', fill: 'forwards' }).onfinish = () => {
      ({ dx, dy } = aim());
      there = `translate(${dx}px, ${dy}px) rotate(720deg) scale(${aim().s})`;
      coin.animate([{ transform: mid }, { transform: there }],
        { duration: 520, easing: 'cubic-bezier(.5,0,.8,1)', fill: 'forwards' }).onfinish = () => fly.onfinish && fly.onfinish();
    };
    fly.onfinish = () => {
      // גולי מחזיק עכשיו מטבע משלו בין הידיים (GoliHome) - המעופף מוסתר
      // עד שהוא זורק אותו בחזרה
      if (detail.onCatch) { coin.style.visibility = 'hidden'; detail.onCatch(); }
      setTimeout(() => {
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
