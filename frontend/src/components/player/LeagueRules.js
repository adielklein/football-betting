import React, { useEffect, useRef, useState } from 'react';

// כללי ליגה מיוחדים (backend/services/leagueRules.js): משחק בוסט, בול במשחק
// שערים, ונגד הזרם. כבויים כברירת מחדל, וחלים מרגע שמדליקים אותם.

const muted = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' };
const sub = { margin: '2px 0 6px', padding: '0.5rem 0.6rem', background: 'var(--surface-2, #f8f9fc)', borderRadius: 10, fontSize: 'var(--fs-sm)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
const selectStyle = { border: '1.5px solid var(--border, #e5e7eb)', borderRadius: 10, padding: '0.3rem 0.5rem', background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', fontWeight: 700, fontFamily: 'inherit', fontSize: 'var(--fs-sm)' };

function Switch({ on, onChange, label, hint }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.5rem 0', cursor: 'pointer' }}>
      <span style={{ flex: 1 }}>
        <b style={{ fontSize: 'var(--fs-sm)', display: 'block' }}>{label}</b>
        <span style={muted}>{hint}</span>
      </span>
      <input type="checkbox" checked={!!on} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, height: 22, accentColor: 'var(--theme-primary, #a50044)' }} />
    </label>
  );
}

function Stepper({ value, min, max, onChange, label }) {
  const b = { width: 30, height: 30, border: 'none', background: 'none', fontWeight: 800, fontSize: 18, color: 'var(--theme-primary-text, #a50044)', cursor: 'pointer', fontFamily: 'inherit' };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', border: '1.5px solid var(--border, #e5e7eb)', borderRadius: 10, background: 'var(--surface, #fff)' }}>
      <button type="button" style={b} aria-label={`פחות ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <b style={{ minWidth: 26, textAlign: 'center', fontSize: 'var(--fs-md)' }}>{value}</b>
      <button type="button" style={b} aria-label={`יותר ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}

// הכרטיס בהגדרות הליגה. patch(body, toast) - כמו בשאר ההגדרות
const EMPTY = { boost: { enabled: false, multiplier: 2 }, bigExact: { enabled: false, minGoals: 5, points: 4 }, contrarian: { enabled: false, points: 1 }, extraTime: { enabled: false, points: 1 } };

export function RulesCard({ rules, patch, cardStyle }) {
  // המסך מתעדכן מיד, והשמירה רצה ברקע: בשרת איטי כל לחיצה על +/− חיכתה
  // לתשובה. ב-+/− שומרים פעם אחת, חצי שנייה אחרי הלחיצה האחרונה
  const [r, setR] = useState({ ...EMPTY, ...(rules || {}) });
  const timer = useRef(null);
  const pending = useRef({});
  useEffect(() => { if (!timer.current) setR({ ...EMPTY, ...(rules || {}) }); }, [rules]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); patch({ rules: pending.current }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const apply = (key, change) => setR((cur) => ({ ...cur, [key]: { ...cur[key], ...change } }));
  const save = (key, change, msg) => { apply(key, change); patch({ rules: { [key]: change } }, msg); };
  const saveLater = (key, change) => {
    apply(key, change);
    pending.current = { ...pending.current, [key]: { ...(pending.current[key] || {}), ...change } };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { const body = pending.current; pending.current = {}; timer.current = null; patch({ rules: body }); }, 600);
  };
  const anyOn = r.boost.enabled || r.bigExact.enabled || r.contrarian.enabled;
  const turnOn = (key, on, msg) => save(key, { enabled: on }, msg);
  return (
    <div style={cardStyle} data-tour="manage-rules">
      <b style={{ fontSize: 'var(--fs-md)' }}>🎲 כללים מיוחדים</b>
      <div style={muted}>חוקי בונוס שאפשר להדליק לליגה הזאת</div>

      <Switch on={r.boost.enabled} onChange={(v) => turnOn('boost', v, v ? '🚀 משחק בוסט הודלק' : 'משחק בוסט כובה')}
        label="🚀 משחק בוסט" hint="כל שחקן בוחר משחק אחד בשבוע, והנקודות שלו בו מוכפלות" />
      {r.boost.enabled && (
        <div style={sub}>
          מכפיל:
          <select value={r.boost.multiplier} onChange={(e) => save('boost', { multiplier: Number(e.target.value) }, 'המכפיל נשמר')} style={selectStyle} aria-label="מכפיל הבוסט">
            <option value={2}>×2</option>
            <option value={3}>×3</option>
          </select>
        </div>
      )}
      <div style={{ borderTop: '1px solid var(--border, #eef0f3)', margin: '4px 0' }} />

      <Switch on={r.bigExact.enabled} onChange={(v) => turnOn('bigExact', v, v ? '🎯 בול במשחק שערים הודלק' : 'בול במשחק שערים כובה')}
        label="🎯 בול במשחק שערים" hint="פגיעה מדויקת במשחק עם הרבה שערים שווה יותר" />
      {r.bigExact.enabled && (
        <div style={sub}>
          כשיש
          <Stepper value={r.bigExact.minGoals} min={2} max={12} label="שערים" onChange={(v) => saveLater('bigExact', { minGoals: v })} />
          שערים ומעלה, בול שווה
          <Stepper value={r.bigExact.points} min={4} max={10} label="נקודות" onChange={(v) => saveLater('bigExact', { points: v })} />
          נק׳
          <div style={{ ...muted, width: '100%' }}>בליגה עם יחסים הכלל הזה לא חל - שם הבול כבר תלוי ביחס</div>
        </div>
      )}
      <div style={{ borderTop: '1px solid var(--border, #eef0f3)', margin: '4px 0' }} />

      <Switch on={r.contrarian.enabled} onChange={(v) => turnOn('contrarian', v, v ? '🐺 נגד הזרם הודלק' : 'נגד הזרם כובה')}
        label="🐺 נגד הזרם" hint="היחיד שהימר על ניצחון של קבוצה, כשכל השאר הימרו נגדה, וצדק - מקבל בונוס" />
      {r.contrarian.enabled && (
        <div style={sub}>
          בונוס של
          <Stepper value={r.contrarian.points} min={1} max={3} label="נקודות" onChange={(v) => saveLater('contrarian', { points: v })} />
          {r.contrarian.points === 1 ? 'נקודה' : 'נק׳'}
          <div style={{ ...muted, width: '100%' }}>רק במשחק שהימרו עליו לפחות 4. מספיק לצדוק בכיוון (הקבוצה ניצחה), והבונוס בא על הנקודות הרגילות</div>
        </div>
      )}

      {anyOn && (
        <div style={{ fontSize: 'var(--fs-xs)', borderRadius: 10, padding: '0.5rem 0.6rem', marginTop: 8, background: 'var(--info-bg, #eaf1fd)', color: 'var(--info-fg, #1560ad)' }}>
          ℹ️ חל מרגע ההדלקה. שבוע שהניקוד שלו כבר חושב לא משתנה.
        </div>
      )}
    </div>
  );
}

// ⏳ הימור הארכה - יושב מתחת לבחירה "90 דקות", כי הוא קיים רק בה
export function ExtraTimeRule({ rules, patch }) {
  const [r, setR] = useState({ ...EMPTY.extraTime, ...(rules?.extraTime || {}) });
  const timer = useRef(null);
  const pending = useRef(null);
  const flush = () => { clearTimeout(timer.current); timer.current = null; if (pending.current) { const points = pending.current; pending.current = null; patch({ rules: { extraTime: { points } } }); } };
  useEffect(() => { if (!timer.current) setR({ ...EMPTY.extraTime, ...(rules?.extraTime || {}) }); }, [rules]);
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (enabled) => { setR((x) => ({ ...x, enabled })); patch({ rules: { extraTime: { enabled } } }, enabled ? '⏳ הימור הארכה הודלק' : 'הימור הארכה כובה'); };
  const setPoints = (points) => { setR((x) => ({ ...x, points })); pending.current = points; clearTimeout(timer.current); timer.current = setTimeout(flush, 600); };
  return (
    <div style={{ borderTop: '1px solid var(--border, #eef0f3)', marginTop: 10, paddingTop: 4 }}>
      <Switch on={r.enabled} onChange={toggle} label="⏳ הימור הארכה" hint="מי שהימר תיקו במשחק נוקאאוט עם הארכה יכול לנחש גם את התוצאה בסוף ההארכה" />
      {r.enabled && (
        <div style={sub}>
          בונוס של
          <Stepper value={r.points} min={1} max={5} label="נקודות" onChange={setPoints} />
          {r.points === 1 ? 'נקודה' : 'נק׳'}
          <div style={{ ...muted, width: '100%' }}>רק על תוצאה מדויקת בסוף ההארכה, בלי פנדלים, ובנוסף לנקודות על 90 הדקות. ניחוש לא נכון לא מוריד כלום. המשחקים המתאימים מזוהים לבד, ואפשר לשנות לכל משחק בלשונית שבועות</div>
        </div>
      )}
    </div>
  );
}

// שורות ההסבר לשחקנים. rules - הכללים שבתוקף בשבוע (מהשרת), odds - יש יחסים
export function rulesLines(rules) {
  if (!rules) return [];
  const out = [];
  if (rules.bigExact) out.push(`🎯 בול במשחק עם ${rules.bigExact.minGoals}+ שערים = ${rules.bigExact.points} נק׳`);
  if (rules.boost) out.push(`🚀 משחק בוסט אחד בשבוע = הנקודות ×${rules.boost.multiplier}`);
  if (rules.contrarian) out.push(`🐺 נגד הזרם: היחיד שהימר על קבוצה שניצחה = +${rules.contrarian.points} ${rules.contrarian.points === 1 ? 'נקודה' : 'נק׳'}`);
  if (rules.extraTime) out.push(`⏳ הימור הארכה: הימרת תיקו במשחק נוקאאוט? אפשר לנחש גם את סוף ההארכה. בול = עוד ${rules.extraTime.points === 1 ? 'נקודה' : `${rules.extraTime.points} נק׳`}`);
  return out;
}
