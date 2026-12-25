import React, { useEffect, useRef, useState } from 'react';
import { API_URL } from '../../config';
import { toast } from '../../services/toast';
import { validGuess, etHit, ptsText } from '../../services/extraTime';
import Score from '../Score';

// ⏳ הימור הארכה (כלל ליגה): מי שהימר תיקו במשחק נוקאאוט עם הארכה יכול לנחש גם
// את התוצאה בסוף ההארכה. רשות. נשמר לבד ברגע ששתי הקוביות מלאות ותקינות

const link = { border: 'none', background: 'none', color: '#2450b5', textDecoration: 'underline', fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', padding: '6px 4px' };
const str = (g) => ({ team1Goals: g ? String(g.team1Goals) : '', team2Goals: g ? String(g.team2Goals) : '' });

export default function ExtraTimeBet({ match, bet, points, onSaved }) {
  const saved = bet.extraTime || null;
  const [open, setOpen] = useState(!!saved);
  const [val, setVal] = useState(() => str(saved));
  const [state, setState] = useState(''); // saving / error
  const queue = useRef(Promise.resolve());
  const last = useRef(0);

  // הניחוש השמור נעלם (ההימור על 90 הדקות השתנה) - מתחילים נקי
  const savedKey = saved ? `${saved.team1Goals}:${saved.team2Goals}` : '';
  const prevKey = useRef(savedKey);
  useEffect(() => {
    if (prevKey.current && !savedKey) setVal(str(null));
    prevKey.current = savedKey;
  }, [savedKey]);

  // הבקשות יוצאות אחת אחרי השנייה, כדי שהאחרונה תמיד תהיה זו שנשארת
  const send = (guess) => {
    const id = ++last.current;
    setState('saving');
    queue.current = queue.current.then(async () => {
      try {
        const r = await fetch(`${API_URL}/bets/extra-time`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ matchId: match._id, guess }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message || 'הימור הארכה לא נשמר');
        if (id === last.current) { setState(''); onSaved(match._id, d.extraTime); }
      } catch (e) {
        if (id === last.current) { setState('error'); toast.error(/[א-ת]/.test(e.message) ? e.message : 'הימור הארכה לא נשמר - בדקו את החיבור'); }
      }
    });
  };

  const change = (field, n) => (e) => {
    const digit = e.target.value.replace(/\D/g, '').slice(-1);
    const next = { ...val, [field]: digit };
    setVal(next);
    const other = field === 'team1Goals' ? 'team2Goals' : 'team1Goals';
    if (digit && next[other] === '') document.getElementById(`et-${match._id}-${n === 1 ? 2 : 1}`)?.focus({ preventScroll: true });
    if (validGuess(bet, next)) send({ team1Goals: Number(next.team1Goals), team2Goals: Number(next.team2Goals) });
  };
  const remove = () => { setOpen(false); setVal(str(null)); if (saved || state) send(null); };

  if (!open) {
    return (
      <div style={{ textAlign: 'center', margin: '0.1rem 0 0.5rem' }}>
        <button type="button" onClick={() => setOpen(true)} style={{ border: '1.5px dashed #2f5fd0', color: '#2450b5', background: '#f1f5ff', borderRadius: 999, minHeight: 36, padding: '0 14px', fontSize: 'var(--fs-xs)', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          ⏳ ואם תהיה הארכה? <bdi dir="ltr">{`+${points}`}</bdi> {points === 1 ? 'נקודה' : 'נק׳'}
        </button>
      </div>
    );
  }
  const filled = val.team1Goals !== '' && val.team2Goals !== '';
  const ok = validGuess(bet, val);
  const isSaved = ok && saved && Number(val.team1Goals) === saved.team1Goals && Number(val.team2Goals) === saved.team2Goals;
  const tile = (field, n) => (
    <input id={`et-${match._id}-${n}`} type="tel" inputMode="numeric" pattern="[0-9]*" autoComplete="off" placeholder="?" className="score-tile"
      value={val[field]} data-filled={val[field] !== '' ? '1' : '0'} onChange={change(field, n)} onFocus={(e) => e.target.select()}
      aria-label={`שערים של ${match[`team${n}`]} בסוף ההארכה`} style={{ width: 42, height: 42 }} />
  );
  const name = { flex: 1, minWidth: 0, textAlign: 'center', fontSize: 'var(--fs-xs)', fontWeight: 700, overflowWrap: 'anywhere' };
  return (
    <div style={{ background: '#f1f5ff', color: '#23314f', border: '1.5px solid #b9cbf7', borderRadius: 12, padding: '0.55rem 0.7rem 0.3rem', margin: '0.2rem 0 0.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 'var(--fs-xs)' }}>⏳ התוצאה בסוף ההארכה (120 דקות)</b>
        <span style={{ background: '#2f5fd0', color: '#fff', borderRadius: 999, padding: '1px 9px', fontSize: 'var(--fs-xs)', fontWeight: 800, whiteSpace: 'nowrap' }}><bdi dir="ltr">{`+${points}`}</bdi> {points === 1 ? 'נקודה' : 'נק׳'}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0.5rem 0 0.3rem' }}>
        <span style={name}>{match.team1}</span>
        {tile('team1Goals', 1)}<b>:</b>{tile('team2Goals', 2)}
        <span style={name}>{match.team2}</span>
      </div>
      <div aria-live="polite" style={{ textAlign: 'center', fontSize: 'var(--fs-xs)', color: '#4d5a75' }}>
        {filled && !ok
          ? <b style={{ color: '#a81f17' }}>השערים לא יכולים לרדת מ-{bet.team1Goals}:{bet.team2Goals}</b>
          : ok && Number(val.team1Goals) === Number(val.team2Goals) ? 'תיקו גם כאן = הולכים לפנדלים' : 'בלי פנדלים. אם אין הארכה, הניחוש פשוט לא נספר'}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, fontSize: 'var(--fs-xs)', fontWeight: 700 }}>
        {state === 'saving' ? 'שומר...' : state === 'error'
          ? <button type="button" style={{ ...link, color: '#a81f17' }} onClick={() => ok && send({ team1Goals: Number(val.team1Goals), team2Goals: Number(val.team2Goals) })}>⚠️ לא נשמר, נסה שוב</button>
          : isSaved ? <span style={{ color: '#1a6b35' }}>✓ נשמר</span> : null}
        <button type="button" style={link} onClick={remove}>{saved ? 'הסרה' : 'סגירה'}</button>
      </div>
    </div>
  );
}

// התגית ב"כל ההימורים": מה ניחשו לסוף ההארכה, ואחרי המשחק - אם זה הביא בונוס
export function ExtraTimeTag({ rules, bet, result }) {
  if (!rules?.extraTime || !bet?.extraTime || !bet.prediction) return null;
  const hit = etHit(bet.prediction, bet.extraTime, result?.finalScore);
  return (
    <span title={`הימור הארכה: התוצאה בסוף 120 הדקות${hit ? ` · ${ptsText(rules.extraTime.points)}` : ''}`} style={{ display: 'inline-block', background: hit ? '#2f5fd0' : '#e8f0ff', color: hit ? '#fff' : '#1f4fa8', borderRadius: 6, padding: '0 5px', fontSize: 'var(--fs-xs)', fontWeight: 800, whiteSpace: 'nowrap', textShadow: 'none' }}>
      ⏳ <Score home={bet.extraTime.team1Goals} away={bet.extraTime.team2Goals} />{hit && ' ✓'}
    </span>
  );
}
