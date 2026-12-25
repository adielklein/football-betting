import React, { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { toast } from '../services/toast';
import { etEligible } from '../services/extraTime';

// ⏳ הימור הארכה אצל המנהל, לכל משחק: האם הוא פתוח ולמה, עם אפשרות לשנות,
// והזנה ידנית של התוצאה בסוף ההארכה אם 365 לא הביא אותה
const small = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' };
const btn = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', borderRadius: 9, minHeight: 32, padding: '0 10px', fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };
const has = (r) => r && r.team1Goals != null && r.team2Goals != null;

export default function ExtraTimeManage({ match, rules, onSaved }) {
  const final = match.result?.finalScore;
  const [g, setG] = useState({ a: '', b: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { setG({ a: has(final) ? String(final.team1Goals) : '', b: has(final) ? String(final.team2Goals) : '' }); }, [final?.team1Goals, final?.team2Goals]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = has(match.result);
  const on = etEligible(match);
  const warn = done && match.result.check90;
  if (!warn && !rules?.extraTime) return null;

  const call = async (path, body, method = 'PATCH') => {
    const r = await fetch(`${API_URL}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'השמירה נכשלה');
  };
  const run = async (fn, ok) => { setBusy(true); try { await fn(); toast.success(ok); await onSaved(); } catch (e) { toast.error(e.message); } setBusy(false); };
  const toggle = () => run(() => call(`/matches/${match._id}`, { etOverride: !on }), !on ? '⏳ הימור הארכה פתוח במשחק הזה' : 'הימור הארכה נסגר במשחק הזה');
  const saveFinal = () => run(async () => {
    await call(`/matches/${match._id}/result`, { team1Goals: match.result.team1Goals, team2Goals: match.result.team2Goals, finalScore: { team1Goals: Number(g.a), team2Goals: Number(g.b) } });
    await call(`/scores/calculate/${match.weekId?._id || match.weekId}`, {}, 'POST');
  }, 'התוצאה נשמרה והניקוד חושב');
  const input = (k, team) => <input inputMode="numeric" value={g[k]} onChange={(e) => setG((x) => ({ ...x, [k]: e.target.value.replace(/\D/g, '').slice(0, 2) }))} aria-label={`שערים של ${team} בסוף ההארכה`} style={{ ...btn, width: 40, padding: 0, textAlign: 'center', cursor: 'text' }} />;
  const manual = match.et?.override === true || match.et?.override === false;
  const draw = done && match.result.team1Goals === match.result.team2Goals;

  return (
    <div style={{ marginTop: 6 }}>
      {warn && <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--warn-fg, #7a5200)', background: 'var(--warn-bg, #fff3cd)', borderRadius: 8, padding: '4px 8px' }}>⚠️ הייתה הארכה, והתוצאה אחרי 90 דקות לא ודאית. כדאי לבדוק ולתקן</div>}
      {rules?.extraTime && !done && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ ...small, flex: 1 }}>⏳ הימור הארכה: <b>{on ? 'פתוח' : 'סגור'}</b> · {manual ? 'נקבע ידנית' : match.et?.reason || 'עוד לא נבדק'}</span>
          <button type="button" style={btn} disabled={busy} onClick={toggle}>{on ? 'לסגור' : 'לפתוח'}</button>
        </div>
      )}
      {rules?.extraTime && draw && (on || has(final)) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ ...small, flex: '1 1 100%' }}>⏳ בסוף ההארכה, בלי פנדלים:</span>
          <span style={small}>{match.team1}</span>{input('a', match.team1)}<b>:</b>{input('b', match.team2)}<span style={small}>{match.team2}</span>
          <button type="button" style={btn} disabled={busy || g.a === '' || g.b === '' || (has(final) && Number(g.a) === final.team1Goals && Number(g.b) === final.team2Goals)} onClick={saveFinal}>לשמור</button>
        </div>
      )}
    </div>
  );
}
