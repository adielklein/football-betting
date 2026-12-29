import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { shirtsForMatch } from '../../data/kits';
import { reportActivity } from '../../services/activity';
import { betLine, goalText } from '../../services/goalReplay';

// 🎬 שידור חוזר של גול. כפתור לכל גול בכרטיס המשחק, כל קבוצה בצד שלה (GoalChips), ולחיצה פותחת
// סצנה תלת-ממדית שמצוירת בזמן אמת מהנתונים של 365 (three/replay). אין כאן
// קובץ וידאו, ולכן אין המתנה ליצירה שלו.
const loadScene = () => import('../../three/replay/scene');

export function GoalChips({ goals, onOpen }) {
  // הקוד נטען ברקע כשיש כפתור על המסך, כדי שהלחיצה תהיה כמעט מיידית
  useEffect(() => {
    if (!goals?.length) return undefined;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500)), stop = window.cancelIdleCallback || clearTimeout;
    const id = idle(() => { loadScene().catch(() => {}); });
    return () => stop(id);
  }, [goals?.length]);
  if (!goals?.length) return null;
  return (
    <div role="group" aria-label="שידורים חוזרים של השערים" onClick={(e) => e.stopPropagation()}
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, alignItems: 'start', margin: '0.5rem 0 0.15rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
      {[1, 2].map((team) => <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>{goals.filter((g) => g.team === team).map((g) => (
        <button key={g.id} type="button" onClick={() => onOpen(g)} aria-label={`שידור חוזר: ${goalText(g)}, ${g.score[0]}-${g.score[1]}`} style={{
          display: 'flex', alignItems: 'center', gap: 5, width: '100%', minHeight: 34, padding: '0 10px', borderRadius: 999, border: 'none',
          background: 'var(--surface-3)', color: 'var(--text)', textAlign: 'right', fontFamily: 'inherit', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', touchAction: 'manipulation'
        }}>
          <span aria-hidden="true" style={{ color: 'var(--theme-primary-text)', fontSize: '0.7rem' }}>▶</span>
          <span style={{ color: 'var(--text-3)', flexShrink: 0 }}>{g.minute}</span>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{goalText({ ...g, minute: '' })}</span>
        </button>
      ))}</div>)}
    </div>
  );
}

const box = { background: 'rgba(255,255,255,0.09)', borderRadius: 11, padding: '8px 2px', textAlign: 'center', fontSize: 11, color: '#b9c5de' };

export default function GoalReplay({ match, goal, venue, prediction, onClose }) {
  const gl = useRef(null), ink = useRef(null), scene = useRef(null), clock = useRef(0);
  const [view, setView] = useState({ shot: '', index: 0, scored: false, panel: false });
  const [state, setState] = useState('loading'); // loading | playing | ended | failed
  const [run, setRun] = useState(0);
  const shirts = useMemo(() => shirtsForMatch(match), [match]);
  const prev = goal.team === 1 ? [goal.score[0] - 1, goal.score[1]] : [goal.score[0], goal.score[1] - 1];
  const now = view.scored ? goal.score : prev;

  useEffect(() => { reportActivity('stats_view', { ref: `שידור חוזר: ${goalText(goal)} · ${match.team1} - ${match.team2}` }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let gone = false, raf = 0, made = null, last = 0, count = 0, spent = 0, key = '';
    const resize = () => made && made.size();
    clock.current = 0; setState('loading');
    loadScene().then(({ createReplay }) => {
      if (gone || !gl.current) return;
      made = createReplay({ canvas: gl.current, overlay: ink.current, goal, shirts, venue });
      scene.current = made;
      made.render(0);
      if (gone) return;
      setState('playing');
      const tick = (at) => {
        raf = requestAnimationFrame(tick);
        const d = last ? at - last : 0;
        last = at;
        if (d > 0 && d < 400) {
          clock.current += d / 1000;
          // איטי מדי לאורך זמן - מורידים איכות (three/replay/scene.js)
          count++; spent += d;
          if (count === 45) { if (spent / count > 27) made.lower(); count = spent = 0; }
        }
        const end = clock.current >= made.duration;
        const v = made.render(clock.current), panel = v.shot === 'map' && v.s > 0.9, k = `${v.index}${v.scored}${panel}`;
        if (k !== key) { key = k; setView({ shot: v.shot, index: v.index, scored: v.scored, panel }); }
        if (end) { cancelAnimationFrame(raf); setState('ended'); }
      };
      raf = requestAnimationFrame(tick);
      window.addEventListener('resize', resize);
    }).catch((err) => { console.warn('goal replay:', err); if (!gone) setState('failed'); });
    return () => { gone = true; cancelAnimationFrame(raf); window.removeEventListener('resize', resize); scene.current = null; if (made) made.dispose(); };
  }, [goal, run]); // eslint-disable-line react-hooks/exhaustive-deps

  // נגיעה - לזווית הבאה
  const skip = () => {
    const s = scene.current;
    if (!s || state !== 'playing') return;
    const next = s.shots.find((x) => x.from > clock.current);
    clock.current = next ? next.from : s.duration;
  };
  const bet = betLine(prediction, goal.score);
  const foot = goal.body === 'H' ? 'ראש' : goal.body === 'L' ? 'שמאל' : 'ימין';
  const dist = Math.max(1, Math.round(Math.hypot(goal.x - goal.ex, goal.z)));
  const chip = { padding: '7px 10px', background: '#10182c' };
  const panel = view.panel || state === 'ended' || state === 'failed';
  const btn = { flex: 1, minHeight: 44, borderRadius: 13, fontFamily: 'inherit', fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer' };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`שידור חוזר: ${goalText(goal)}`} data-no-swipe="" dir="rtl"
      style={{ position: 'fixed', inset: 0, zIndex: 11500, background: '#050912', display: 'flex', justifyContent: 'center' }}>
      <div onClick={skip} style={{ position: 'relative', width: '100%', maxWidth: 480, height: '100%', overflow: 'hidden', color: '#fff' }}>
        {/* קנבס חדש בכל הפעלה: ההקשר של הקודם משוחרר בסיום */}
        <canvas key={`g${run}`} ref={gl} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
        <canvas key={`i${run}`} ref={ink} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />

        <div style={{ position: 'absolute', top: 'calc(12px + env(safe-area-inset-top, 0px))', left: 12, right: 12, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', borderRadius: 9, overflow: 'hidden', fontWeight: 800, fontSize: 13, boxShadow: '0 3px 12px rgba(0,0,0,0.5)', maxWidth: '100%' }}>
              <span style={{ ...chip, background: '#ffd23f', color: '#111', direction: 'ltr' }}>{goal.minute}</span>
              <span style={{ ...chip, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{match.team1}</span>
              <span aria-live="polite" style={{ ...chip, background: '#fff', color: '#111', whiteSpace: 'nowrap' }}><bdi dir="ltr">{now[1]} - {now[0]}</bdi></span>
              <span style={{ ...chip, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{match.team2}</span>
            </div>
            {state === 'playing' && view.index > 0 && view.shot !== 'joy' && (
              <span style={{ display: 'inline-block', marginTop: 6, background: '#d11a28', borderRadius: 7, padding: '3px 9px', fontSize: 12, fontWeight: 800 }}>● {view.shot === 'slow' ? 'הילוך איטי' : 'שידור חוזר'}</span>
            )}
          </div>
          <button type="button" onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="סגור" style={{ flexShrink: 0, border: 'none', background: 'rgba(0,0,0,0.5)', color: '#fff', width: 40, height: 40, borderRadius: '50%', fontSize: '1.05rem', cursor: 'pointer' }}>✕</button>
        </div>

        {state === 'loading' && <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontWeight: 800 }}>⚽ רגע...</div>}

        {panel && (
          <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', left: 12, right: 12, bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))', background: 'rgba(11,20,43,0.95)', border: '1px solid rgba(255,255,255,0.17)', borderRadius: 20, padding: '13px 15px', animation: 'slideUp 0.35s ease both' }}>
            {state === 'failed' && <div style={{ fontSize: 'var(--fs-xs)', color: '#ffd23f', marginBottom: 6 }}>השידור לא נפתח במכשיר הזה. אלה הפרטים של הגול:</div>}
            <div style={{ fontWeight: 900, fontSize: 18 }}><span style={{ color: '#ffd23f', fontSize: 14 }}>{goal.minute}</span> {goal.scorer.full || goal.scorer.name}{goal.own ? ' (שער עצמי)' : goal.kind === 'pen' ? ' (פנדל)' : ''}</div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${goal.assist ? 4 : 3}, minmax(0, 1fr))`, gap: 6, margin: '10px 0' }}>
              {[[`${dist} מ׳`, 'מרחק'], goal.xg != null && !goal.own ? [`${Math.max(1, Math.round(goal.xg * 100))}%`, 'סיכוי לגול'] : [`${goal.ey.toFixed(1)} מ׳`, 'גובה'], [foot, goal.body === 'H' ? 'נגיחה' : 'רגל'], goal.assist && [goal.assist.name, 'בישול']].filter(Boolean).map(([v, l]) => (
                <div key={l} style={box}><b style={{ display: 'block', fontSize: 15, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</b>{l}</div>
              ))}
            </div>
            {bet && <div style={{ borderRadius: 12, padding: '9px 12px', fontWeight: 800, fontSize: 'var(--fs-sm)', display: 'flex', justifyContent: 'space-between', gap: 8, background: bet.bg, color: bet.fg }}><span>ההימור שלך <bdi dir="ltr">{prediction.team2Goals} - {prediction.team1Goals}</bdi></span><span>{bet.text}</span></div>}
            <div style={{ fontSize: 11, color: '#93a2c4', textAlign: 'center', margin: '8px 0 0' }}>המיקום, הפינה והשחקנים: נתוני 365 · התנועה: המחשה</div>
            {(state === 'ended' || state === 'failed') && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                {state === 'ended' && <button type="button" onClick={() => { setView({ shot: '', index: 0, scored: false, panel: false }); setRun((x) => x + 1); }} style={{ ...btn, border: 'none', background: '#fff', color: '#111' }}>▶ לראות שוב</button>}
                <button type="button" onClick={onClose} style={{ ...btn, border: '1px solid rgba(255,255,255,0.45)', background: 'transparent', color: '#fff' }}>סגור</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
