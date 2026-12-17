import React from 'react';

// כללי ליגה מיוחדים (backend/services/leagueRules.js): משחק בוסט, ובול במשחק
// שערים. נשמרים בליגה עם חודש התחלה, כדי שאפשר יהיה להדליק עכשיו ושייכנסו
// לתוקף רק בחודש הבא.

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const monthLabel = (v) => {
  const [y, m] = String(v || '').split('-').map(Number);
  return y && m ? `1 ב${MONTHS[m - 1]} ${y}` : 'מיד';
};
const monthOptions = (current) => {
  const now = new Date();
  const list = Array.from({ length: 7 }, (_, i) => ym(new Date(now.getFullYear(), now.getMonth() + i, 1)));
  if (current && !list.includes(current)) list.unshift(current);
  return list;
};
const nextMonth = () => { const n = new Date(); return ym(new Date(n.getFullYear(), n.getMonth() + 1, 1)); };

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
export function RulesCard({ rules, patch, cardStyle }) {
  const r = rules || { boost: { enabled: false, multiplier: 2 }, bigExact: { enabled: false, minGoals: 5, points: 4 }, from: null };
  const anyOn = r.boost.enabled || r.bigExact.enabled;
  // הדלקה ראשונה: בתוקף מהחודש הבא, אלא אם כבר נבחר חודש
  const turnOn = (key, on, msg) => patch({ rules: { [key]: { enabled: on }, ...(on && !anyOn && !r.from ? { from: nextMonth() } : {}) } }, msg);
  return (
    <div style={cardStyle} data-tour="manage-rules">
      <b style={{ fontSize: 'var(--fs-md)' }}>🎲 כללים מיוחדים</b>
      <div style={muted}>חוקי בונוס שאפשר להדליק לליגה הזאת</div>

      <Switch on={r.boost.enabled} onChange={(v) => turnOn('boost', v, v ? '🚀 משחק בוסט הודלק' : 'משחק בוסט כובה')}
        label="🚀 משחק בוסט" hint="כל שחקן בוחר משחק אחד בשבוע, והנקודות שלו בו מוכפלות" />
      {r.boost.enabled && (
        <div style={sub}>
          מכפיל:
          <select value={r.boost.multiplier} onChange={(e) => patch({ rules: { boost: { multiplier: Number(e.target.value) } } }, 'המכפיל נשמר')} style={selectStyle} aria-label="מכפיל הבוסט">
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
          <Stepper value={r.bigExact.minGoals} min={2} max={12} label="שערים" onChange={(v) => patch({ rules: { bigExact: { minGoals: v } } })} />
          שערים ומעלה, בול שווה
          <Stepper value={r.bigExact.points} min={4} max={10} label="נקודות" onChange={(v) => patch({ rules: { bigExact: { points: v } } })} />
          נק׳
          <div style={{ ...muted, width: '100%' }}>בליגה עם יחסים הכלל הזה לא חל - שם הבול כבר תלוי ביחס</div>
        </div>
      )}

      {anyOn && (
        <>
          <div style={{ borderTop: '1px solid var(--border, #eef0f3)', margin: '4px 0' }} />
          <div style={{ ...sub, background: 'none', padding: '0.4rem 0 0' }}>
            📅 בתוקף החל מ־
            <select value={r.from || ''} onChange={(e) => patch({ rules: { from: e.target.value || null } }, 'נשמר')} style={selectStyle} aria-label="בתוקף החל מ">
              <option value="">מיד (גם החודש)</option>
              {monthOptions(r.from).map((v) => <option key={v} value={v}>{monthLabel(v)}</option>)}
            </select>
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', borderRadius: 10, padding: '0.5rem 0.6rem', marginTop: 8, background: 'var(--info-bg, #eaf1fd)', color: 'var(--info-fg, #1560ad)' }}>
            ℹ️ {r.from ? `שבועות מלפני ${monthLabel(r.from).replace(/^1 ב/, '')} נשארים לפי החוקים הרגילים.` : 'חל על כל השבועות, גם על אלה של החודש הזה.'} שבוע שהניקוד שלו כבר חושב לא משתנה.
          </div>
        </>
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
  return out;
}
