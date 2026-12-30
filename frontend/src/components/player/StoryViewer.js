import React, { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../services/backClose';
import { createPortal } from 'react-dom';
import GoliSprite from '../GoliSprite';
import { teamScarf } from '../goliScarf';
import { reducedMotion } from '../../services/motion';
import { reportActivity, reportStoryProgress } from '../../services/activity';

// מסכים מתחלפים בסגנון סטוריז: פסי התקדמות למעלה, מעבר אוטומטי, נגיעה בצד
// שמאל = הבא ובצד ימין = הקודם (כמו בעברית), לחיצה ממושכת עוצרת.
// משמש את "סיפור השבוע" (services/weeklyStory.js) ואת סיכום העונה.
//
// מסך: { theme, title, sub?, big?, bigLabel?, match?, score?, chip?, guess?,
//        result?, note?, lines?, mood, crown? }

const THEMES = {
  green: 'linear-gradient(160deg, #1f8a4c, #0b3d24)',
  purple: 'linear-gradient(160deg, #7c3aed, #2e1065)',
  orange: 'linear-gradient(160deg, #f59e0b, #b45309)',
  gold: 'linear-gradient(160deg, #eab308, #92400e)',
  red: 'radial-gradient(circle at 30% 20%, #ef4444, #7f1d1d)',
  team: 'linear-gradient(160deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))',
  night: 'linear-gradient(160deg, #111827, #374151)',
  blue: 'linear-gradient(160deg, #2563eb, #1e1b4b)'
};
const SLIDE_MS = 5500;

const glass = { background: 'rgba(255,255,255,0.15)', borderRadius: 18, padding: '1rem', marginTop: '1.2rem' };

function Slide({ s, still }) {
  return (
    <div style={{ position: 'absolute', inset: 0, padding: '3.2rem 1.2rem 7.5rem', display: 'flex', flexDirection: 'column', color: '#fff', textAlign: 'right' }}>
      {s.kicker && <div style={{ fontWeight: 800, fontSize: 'var(--fs-xs)', opacity: 0.85 }}>{s.kicker}</div>}
      <h2 style={{ margin: '0.5rem 0 0.2rem', fontSize: '1.55rem', fontWeight: 900, lineHeight: 1.2 }}>{s.title}</h2>
      {s.sub && <div style={{ fontSize: 'var(--fs-sm)', opacity: 0.9 }}>{s.sub}</div>}

      {s.big != null && (
        <div style={{ textAlign: 'center', marginTop: '1.4rem' }}>
          <div style={{ fontSize: s.big.length > 4 ? '4rem' : '6.5rem', fontWeight: 900, lineHeight: 1, letterSpacing: '-2px', direction: 'ltr' }}>{s.big}</div>
          {s.bigLabel && <div style={{ fontSize: '1.3rem', fontWeight: 900, marginTop: 4 }}>{s.bigLabel}</div>}
        </div>
      )}

      {s.hero && (
        <div style={{ textAlign: 'center', marginTop: '1.6rem' }}>
          <div style={{ fontSize: '2.4rem', fontWeight: 900, lineHeight: 1.15 }}>{s.hero}</div>
          {s.sub2 && <div style={{ fontSize: 'var(--fs-sm)', marginTop: '0.6rem', opacity: 0.92 }}>{s.sub2}</div>}
        </div>
      )}

      {s.match && s.score && (
        <div style={{ ...glass, textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 'var(--fs-md)' }}>{s.match}</div>
          <div style={{ fontSize: '3.6rem', fontWeight: 900, margin: '0.3rem 0', direction: 'ltr' }}>{s.score}</div>
          {s.chip && <span style={{ display: 'inline-block', background: '#fff', color: '#15803d', borderRadius: 999, padding: '0.25rem 0.8rem', fontWeight: 800 }}>{s.chip}</span>}
        </div>
      )}

      {s.match && s.guess && (
        <div style={{ ...glass }}>
          <div style={{ fontWeight: 800, fontSize: 'var(--fs-md)', textAlign: 'center' }}>{s.match}</div>
          <div style={{ display: 'flex', justifyContent: 'space-around', marginTop: '0.6rem', textAlign: 'center' }}>
            <div><div style={{ fontSize: 'var(--fs-xs)', opacity: 0.85 }}>ניחשת</div><div style={{ fontSize: '2.2rem', fontWeight: 900, direction: 'ltr' }}>{s.guess}</div></div>
            <div><div style={{ fontSize: 'var(--fs-xs)', opacity: 0.85 }}>נגמר</div><div style={{ fontSize: '2.2rem', fontWeight: 900, direction: 'ltr' }}>{s.result}</div></div>
          </div>
          {s.note && <div style={{ textAlign: 'center', marginTop: '0.4rem', opacity: 0.92 }}>{s.note}</div>}
        </div>
      )}

      {s.bar != null && (
        <div style={{ ...glass, textAlign: 'center' }}>
          {s.barTitle && <div style={{ fontSize: '2rem', fontWeight: 900 }}>{s.barTitle}</div>}
          {s.barSub && <div style={{ fontSize: 'var(--fs-sm)', marginTop: 4 }}>{s.barSub}</div>}
          <div style={{ height: 14, background: 'rgba(255,255,255,0.25)', borderRadius: 9, marginTop: '0.8rem', overflow: 'hidden' }}>
            <div style={{ width: `${Math.max(3, Math.min(100, s.bar))}%`, height: '100%', background: '#fff', borderRadius: 9 }} />
          </div>
          <div style={{ marginTop: 6, fontWeight: 800 }}>{Math.round(s.bar)}%</div>
        </div>
      )}

      {Array.isArray(s.lines) && s.lines.filter(Boolean).length > 0 && (
        <div style={{ ...glass, fontWeight: 700, lineHeight: 1.6, fontSize: 'var(--fs-sm)' }}>
          {s.lines.filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}

      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'center' }}>
        <GoliSprite mood={s.mood || 'idle'} stepKey={s.title} size={120} still={still} talk={false} crown={!!s.crown} scarf={s.mood === 'idle' || s.mood === 'wave' ? teamScarf() : null} />
      </div>
    </div>
  );
}

export default function StoryViewer({ slides = [], onClose, actionLabel, onAction, labelledBy = 'story-title', track, progress }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = reducedMotion();
  const holdAt = useRef(0);
  const n = slides.length;

  // יומן פעילות: מי צפה בסיפור / בסיכום (track = { kind, ref })
  useEffect(() => {
    if (track && n) reportActivity(track.kind, { ref: track.ref });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // כמה מסכים ראו (progress = { kind, ref }): בפתיחה, ובכל פעם שמגיעים למסך
  // רחוק יותר. המנהל רואה את זה בפאנל (מערכת ← פעילות ← סיכומים)
  const sentMax = useRef(0);
  useEffect(() => {
    if (!progress || !progress.ref || !n || i + 1 <= sentMax.current) return;
    const open = sentMax.current === 0;
    sentMax.current = i + 1;
    reportStoryProgress({ ...progress, total: n, seen: i + 1, open });
  }, [i, n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (paused || still || i >= n - 1) return undefined;
    const t = setTimeout(() => setI((x) => Math.min(n - 1, x + 1)), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, paused, still, n]);

  useBackClose(n > 0, onClose);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') setI((x) => Math.min(n - 1, x + 1));
      else if (e.key === 'ArrowRight') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [n, onClose]);

  if (!n) return null;
  const s = slides[i];

  // נגיעה קצרה מחליפה מסך; לחיצה ממושכת רק עוצרת
  const onDown = () => { holdAt.current = Date.now(); setPaused(true); };
  const onUp = (e) => {
    setPaused(false);
    if (Date.now() - holdAt.current > 350) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX ?? (e.changedTouches && e.changedTouches[0]?.clientX) ?? r.left) - r.left;
    if (x < r.width / 2) setI((v) => Math.min(n - 1, v + 1));
    else setI((v) => Math.max(0, v - 1));
  };

  // נפתח ישירות ב-body: בתוך לשונית (עם transform משלה) חלון קבוע נצבע מתחת
  // לסרגל הניווט התחתון
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby={labelledBy} data-no-swipe="" dir="rtl"
      style={{ position: 'fixed', inset: 0, zIndex: 11500, background: '#000', display: 'flex', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: '100%', maxWidth: 480, height: '100%', background: THEMES[s.theme] || THEMES.green, transition: 'background .4s ease', overflow: 'hidden' }}>
        {/* פסי התקדמות */}
        <div style={{ position: 'absolute', top: 'calc(10px + env(safe-area-inset-top, 0px))', left: 12, right: 12, display: 'flex', gap: 4, zIndex: 2 }}>
          {slides.map((_, k) => (
            <span key={k} style={{ flex: 1, height: 3, borderRadius: 3, background: 'rgba(255,255,255,0.3)', overflow: 'hidden' }}>
              <span style={{
                display: 'block', height: '100%', background: '#fff', width: k < i ? '100%' : k > i ? '0%' : (still ? '100%' : undefined),
                animation: k === i && !still ? `storyBar ${SLIDE_MS}ms linear both` : 'none', animationPlayState: paused ? 'paused' : 'running',
                transformOrigin: 'right'
              }} />
            </span>
          ))}
        </div>
        <style>{'@keyframes storyBar { from { width: 0% } to { width: 100% } } @keyframes storyIn { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }'}</style>
        <button type="button" onClick={onClose} aria-label="סגור" style={{
          position: 'absolute', top: 'calc(22px + env(safe-area-inset-top, 0px))', left: 10, zIndex: 3, border: 'none', background: 'rgba(0,0,0,0.25)',
          color: '#fff', width: 36, height: 36, borderRadius: '50%', fontSize: '1.1rem', cursor: 'pointer'
        }}>✕</button>

        {/* אזור הנגיעה - כל המסך מלבד הכפתורים */}
        <div key={i} id={labelledBy} onPointerDown={onDown} onPointerUp={onUp} onPointerLeave={() => setPaused(false)}
          style={{ position: 'absolute', inset: 0, animation: still ? 'none' : 'storyIn .35s ease both', touchAction: 'manipulation', userSelect: 'none' }}>
          <Slide s={s} still={still} />
        </div>

        <div style={{ position: 'absolute', left: 16, right: 16, bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))', display: 'flex', gap: '0.5rem', zIndex: 3 }}>
          <button type="button" onClick={onClose} style={{ flex: '0 0 auto', minHeight: 46, padding: '0 1.1rem', borderRadius: 14, border: '1px solid rgba(255,255,255,0.5)', background: 'rgba(0,0,0,0.18)', color: '#fff', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>סגור</button>
          {i < n - 1 ? (
            <button type="button" onClick={() => setI(i + 1)} style={{ flex: 1, minHeight: 46, borderRadius: 14, border: 'none', background: '#fff', color: '#111', fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>הבא ←</button>
          ) : onAction ? (
            <button type="button" onClick={onAction} style={{ flex: 1, minHeight: 46, borderRadius: 14, border: 'none', background: '#fff', color: '#111', fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer' }}>{actionLabel}</button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
