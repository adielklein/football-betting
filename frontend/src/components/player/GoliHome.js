import React, { useEffect, useRef, useState } from 'react';
import GoliSprite, { CATCH } from '../GoliSprite';
import { themeIcon } from './HotCoin';
import { reducedMotion } from '../../services/motion';
import { homeLine, petStage, PET_LINES, PET_ROUND } from '../../services/goliHome';

// הבית הקבוע של גולי: בכרטיס ההתקדמות בלשונית ההימורים. אומר כמה נשאר
// למלא, חוגג כשהכל מולא, מגיב לליטוף (כמה נגיעות ברצף) ותופס את המטבע
// שקופץ מהכותרת כשמחממים אותו (HotCoin ב-PlayerHeader).
const REACT_MS = 2600;
// הנגיעות נספרות ברצף כל עוד לא עברו 30 שניות מהנגיעה הקודמת - גם אחרי
// שהתגובה נגמרה, כך שאפשר להמשיך לשלב הבא בקצב רגוע
const TAP_GAP = 30000;
const SIZE = 40;

export default function GoliHome({ saved, total, urgent }) {
  const still = reducedMotion();
  const [react, setReact] = useState(null); // { stage, key }
  const [party, setParty] = useState(false);
  const [squish, setSquish] = useState(0);
  const taps = useRef({ n: 0, at: 0 });
  const timer = useRef(0);
  const boxRef = useRef(null);
  const done = total > 0 && saved >= total;

  // חגיגה כשהמשחק האחרון מולא (לא כשנכנסים ללשונית כשהכל כבר מולא)
  const prevDone = useRef(done);
  useEffect(() => {
    if (done && !prevDone.current) {
      setParty(true);
      const t = setTimeout(() => setParty(false), 2800);
      prevDone.current = done;
      return () => clearTimeout(t);
    }
    prevDone.current = done;
    return undefined;
  }, [done]);

  const show = (stage, ms = REACT_MS) => {
    clearTimeout(timer.current);
    setReact({ stage, key: Date.now() });
    timer.current = setTimeout(() => setReact(null), ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const onTap = () => {
    const now = Date.now();
    const t = taps.current;
    t.n = now - t.at < TAP_GAP && t.n < PET_ROUND ? t.n + 1 : 1;
    t.at = now;
    setSquish((k) => k + 1);
    const stage = petStage(t.n);
    if (stage) show(stage);
  };

  // המטבע מהכותרת: אם גולי נראה על המסך הוא מתנדב לתפוס - מרים ידיים,
  // תופס (המטבע נוחת בין הידיים), ואחרי רגע "אאוץ', חם" וזורק בחזרה
  const [holding, setHolding] = useState(null); // { img, emoji } של המטבע שבידיים
  useEffect(() => {
    const onCoin = (e) => {
      const el = boxRef.current;
      const d = e.detail;
      if (!el || !d || d.target) return;
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return;
      // מידות הכדור בתוך GoliSprite (רוחב size, גובה size×1.15, קוטר 0.8),
      // והמקום שבין הידיים בתמונת caught (מרכז הכדור שם ב-108,115, רדיוס 101)
      const k = (SIZE * 0.8) / 2 / 101;
      d.target = el;
      d.point = () => {
        const b = el.getBoundingClientRect();
        return { x: b.left + SIZE / 2 + (CATCH.x - 108) * k, y: b.top + SIZE * 1.15 * 0.46 + (CATCH.y - 115) * k, size: CATCH.d * k };
      };
      show('ready', 4000);
      d.onCatch = () => { setHolding(themeIcon()); show('caught', 4000); };
      d.onThrow = () => { setHolding(null); show('hot', 1700); };
    };
    window.addEventListener('goli-coin', onCoin);
    return () => window.removeEventListener('goli-coin', onCoin);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stage = react && react.stage;
  const line = stage ? PET_LINES[stage] : homeLine({ saved, total, urgent });
  const mood = ['ready', 'caught', 'hot'].includes(stage) ? stage : party || stage === 'laugh' ? 'celebrate' : stage === 'enough' ? 'sad' : 'idle';
  const anim = still ? 'none'
    : stage === 'dizzy' ? 'gh-dizzy .7s ease-in-out 3'
    : stage === 'tickle' ? 'gh-wiggle .25s ease-in-out 6'
    : stage === 'enough' ? 'gh-shake .4s ease-in-out 2'
    : 'none';

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, margin: '-12px 0 -8px' }}>
      <style>{`
        @keyframes gh-squish { 0% { transform: scale(1) } 35% { transform: scale(1.15, .82) } 70% { transform: scale(.94, 1.08) } 100% { transform: none } }
        @keyframes gh-dizzy { 0% { transform: rotate(0) } 50% { transform: rotate(200deg) } 100% { transform: rotate(360deg) } }
        @keyframes gh-wiggle { 0%, 100% { transform: rotate(0) } 50% { transform: rotate(-12deg) } }
        @keyframes gh-shake { 0%, 100% { transform: translateX(0) } 25% { transform: translateX(-4px) } 75% { transform: translateX(4px) } }
        @keyframes gh-in { from { opacity: 0; transform: scale(.85) } to { opacity: 1; transform: none } }
        @keyframes gh-stars { 0% { transform: rotate(0) } 100% { transform: rotate(360deg) } }
      `}</style>
      <button type="button" ref={boxRef} onClick={onTap} aria-label="גולי" data-goli-home=""
        style={{ border: 'none', background: 'none', padding: 0, margin: 0, cursor: 'pointer', position: 'relative', lineHeight: 0, flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}>
        <span key={squish} style={{ display: 'inline-block', animation: still || !squish ? 'none' : 'gh-squish .35s ease-out', transformOrigin: '50% 90%' }}>
          <span key={react ? react.key : 'calm'} style={{ display: 'inline-block', animation: anim, transformOrigin: '50% 46%' }}>
            <GoliSprite mood={mood} stepKey={stage || (party ? 'party' : 'home')} size={SIZE} still={still} talk={false}
              held={stage === 'caught' && holding ? (
                <span style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%',
                  backgroundImage: holding.img, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
                  fontSize: SIZE * 0.3, lineHeight: 1, filter: 'sepia(1) saturate(4) hue-rotate(-25deg) brightness(1.2)'
                }}>{holding.img ? null : (holding.emoji || '⚽')}</span>
              ) : null} />
          </span>
        </span>
        {/* מסמיק */}
        {stage === 'tickle' && (
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <span style={{ position: 'absolute', left: 6, top: 23, width: 9, height: 6, borderRadius: '50%', background: 'rgba(255,90,120,.75)', filter: 'blur(1.5px)' }} />
            <span style={{ position: 'absolute', right: 6, top: 23, width: 9, height: 6, borderRadius: '50%', background: 'rgba(255,90,120,.75)', filter: 'blur(1.5px)' }} />
          </span>
        )}
        {/* מסוחרר: כוכבים סביב הראש */}
        {stage === 'dizzy' && (
          <span aria-hidden="true" style={{ position: 'absolute', left: 4, right: 4, top: -8, height: 16, animation: still ? 'none' : 'gh-stars 1s linear infinite', fontSize: 10, lineHeight: 1, pointerEvents: 'none' }}>
            <span style={{ position: 'absolute', left: 0, top: 4 }}>💫</span>
            <span style={{ position: 'absolute', right: 0, top: 2 }}>⭐</span>
          </span>
        )}
      </button>
      {line && (
        <span key={stage || line} role="status" style={{
          background: 'var(--surface-3, #eef0f3)', color: 'var(--text, #23272f)', borderRadius: 12, padding: '3px 8px',
          // עד שתי שורות במקום חיתוך ב"..." - כשאין מקום המשפט נגמר בשורה השנייה
          fontSize: 'var(--fs-xs)', fontWeight: 800, lineHeight: 1.25, minWidth: 0, overflow: 'hidden',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere',
          animation: still ? 'none' : 'gh-in .25s ease-out both'
        }}>{String(line).replace(/ (\S+)$/, "\u00a0$1")}</span>
      )}
    </span>
  );
}

// גולי שישן במסך "ממתינים לשבוע החדש": גם הוא תופס את המטבע מהכותרת -
// מתעורר, מרים ידיים, תופס, "אאוץ', חם" וזורק בחזרה, ואז חוזר לישון
export function SleepyGoli({ size = 92 }) {
  const still = reducedMotion();
  const boxRef = useRef(null);
  const [stage, setStage] = useState(null);
  const [holding, setHolding] = useState(null);
  const timer = useRef(0);
  const show = (s, ms) => {
    clearTimeout(timer.current);
    setStage(s);
    timer.current = setTimeout(() => setStage(null), ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const onCoin = (e) => {
      const el = boxRef.current;
      const d = e.detail;
      if (!el || !d || d.target) return;
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return;
      const k = (size * 0.8) / 2 / 101;
      d.target = el;
      d.point = () => {
        const b = el.getBoundingClientRect();
        return { x: b.left + size / 2 + (CATCH.x - 108) * k, y: b.top + size * 1.15 * 0.46 + (CATCH.y - 115) * k, size: CATCH.d * k };
      };
      show('ready', 4000);
      d.onCatch = () => { setHolding(themeIcon()); show('caught', 4000); };
      d.onThrow = () => { setHolding(null); show('hot', 1700); };
    };
    window.addEventListener('goli-coin', onCoin);
    return () => window.removeEventListener('goli-coin', onCoin);
  }, [size]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = stage ? PET_LINES[stage] : null;
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <span ref={boxRef} style={{ display: 'inline-block', lineHeight: 0 }}>
        <GoliSprite mood={stage || 'sleep'} stepKey={stage || 'sleep'} size={size} still={still} talk={false}
          held={stage === 'caught' && holding ? (
            <span style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%',
              backgroundImage: holding.img, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
              fontSize: size * 0.3, lineHeight: 1, filter: 'sepia(1) saturate(4) hue-rotate(-25deg) brightness(1.2)'
            }}>{holding.img ? null : (holding.emoji || '⚽')}</span>
          ) : null} />
      </span>
      <span role="status" style={{
        minHeight: 22, visibility: line ? 'visible' : 'hidden', background: 'var(--surface-3, #eef0f3)', color: 'var(--text, #23272f)',
        borderRadius: 12, padding: '3px 10px', fontSize: 'var(--fs-xs)', fontWeight: 800
      }}>{line || ' '}</span>
    </span>
  );
}
