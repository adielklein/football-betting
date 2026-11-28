import React, { useEffect, useRef, useState } from 'react';
import GoliSprite from './GoliSprite';
import { teamScarf } from './goliScarf';
import { reducedMotion } from '../services/motion';

// גולי קופץ מלמטה, חוגג ואומר משפט קצר, ונעלם אחרי כמה שניות - או, עם
// sticky (הודעות גול), נשאר עד שסוגרים ב-✕. הודעה חדשה מחליפה הודעה כזו
// מיד (המצב העדכני הוא מה שחשוב), והודעות רגילות מחכות בתור.
// מופעל מכל מקום עם goliPop({ mood, text, sub?, ms?, sticky? }) - services/goliPop.js
const SHOW_MS = 3200;

export default function GoliPop() {
  const [pop, setPop] = useState(null);
  const timer = useRef(0);
  const still = reducedMotion();

  // תור: כמה הודעות שמגיעות יחד (למשל שני גולים באותה דקה במשחקים שונים)
  // מוצגות אחת אחרי השנייה, ולא אחת מעל השנייה
  const queue = useRef([]);
  const showing = useRef(false);
  const showNext = () => {
    clearTimeout(timer.current);
    const next = queue.current.shift();
    if (!next) { showing.current = false; setPop(null); return; }
    showing.current = true;
    current.current = next;
    setPop({ ...next, key: Date.now() + Math.random() });
    if (!next.sticky) timer.current = setTimeout(showNext, next.ms || SHOW_MS);
  };
  const current = useRef(null);
  useEffect(() => {
    const on = (e) => {
      queue.current.push(e.detail || {});
      // הודעה שנשארת עד סגירה לא חוסמת את הבאות - החדשה מחליפה אותה
      if (!showing.current || (current.current && current.current.sticky)) showNext();
    };
    window.addEventListener('goli-pop', on);
    return () => { window.removeEventListener('goli-pop', on); clearTimeout(timer.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pop) return null;
  return (
    <div
      key={pop.key}
      role="status"
      style={{
        position: 'fixed', zIndex: 10500, left: 0, right: 0, margin: '0 auto', width: 'max-content', maxWidth: 'calc(100vw - 32px)',
        bottom: 'calc(14px + var(--bottom-nav-h, 0px) + env(safe-area-inset-bottom, 0px))',
        display: 'flex', alignItems: 'center', gap: '0.4rem', direction: 'rtl',
        animation: still ? 'none' : 'goliPopIn .45s cubic-bezier(.2,1.4,.4,1) both'
      }}
    >
      <style>{'@keyframes goliPopIn { 0% { transform: translateY(120%) scale(.6); opacity: 0 } 100% { transform: none; opacity: 1 } }'}</style>
      <GoliSprite mood={pop.mood || 'celebrate'} stepKey={pop.key} size={78} still={still} scarf={teamScarf()} />
      <div style={{
        background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', borderRadius: '16px', padding: '0.55rem 0.85rem',
        fontWeight: 800, fontSize: 'var(--fs-sm)', boxShadow: '0 8px 26px rgba(0,0,0,0.25)', maxWidth: '230px', lineHeight: 1.35,
        position: 'relative', paddingInlineEnd: '1.9rem'
      }}>
        {pop.text}
        {pop.sub && <div style={{ fontWeight: 600, fontSize: 'var(--fs-xs)', color: 'var(--text-2, #4b5563)', marginTop: 2 }}>{pop.sub}</div>}
        <button type="button" onClick={showNext} aria-label="סגור" style={{
          position: 'absolute', top: 4, insetInlineEnd: 4, width: 26, height: 26, borderRadius: '50%', border: 'none',
          background: 'var(--surface-3, #eef0f3)', color: 'var(--text-2, #3d434c)', fontSize: '0.8rem', fontWeight: 900,
          lineHeight: 1, cursor: 'pointer', padding: 0
        }}>✕</button>
      </div>
    </div>
  );
}
