import React, { useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { rulesLines } from './LeagueRules';

// 🚀 משחק בוסט (כלל ליגה מיוחד): פס עליון במסך ההימורים, וכפתור בכל משחק.
// הכללים עצמם - backend/services/leagueRules.js

export const BOOST = '#ff7a00';

// הכללים שבתוקף בשבוע (null = אין)
export function useWeekRules(weekId) {
  const [rules, setRules] = useState(null);
  useEffect(() => {
    setRules(null);
    if (!weekId) return undefined;
    let off = false;
    fetch(`${API_URL}/bets/rules/${weekId}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off) setRules(d?.rules || null); }).catch(() => {});
    return () => { off = true; };
  }, [weekId]);
  return rules;
}

// הפס שמעל המשחקים הפתוחים: מה הבוסט שלך, וההסבר על כללי הליגה
export function RulesStrip({ rules, boostMatch, boostLocked }) {
  const [open, setOpen] = useState(false);
  if (!rules) return null;
  const lines = rulesLines(rules);
  return (
    <div data-tour="rules-strip" style={{ background: 'var(--surface, #fff)', border: `1.5px solid ${rules.boost ? '#ffd2a8' : 'var(--border, #e5e7eb)'}`, borderRadius: 14, padding: '0.5rem 0.7rem', margin: '0.5rem 0', fontSize: 'var(--fs-sm)', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ flex: 1 }}>
          {rules.boost ? (
            boostMatch
              ? <>🚀 <b>הבוסט שלך:</b> {boostMatch.team1} - {boostMatch.team2} (×{rules.boost.multiplier}){boostLocked ? ' · 🔒 המשחק התחיל' : ''}</>
              : <>🚀 <b>עוד לא בחרת משחק בוסט</b> - לוחצים על 🚀 באחד המשחקים</>
          ) : <>🎲 <b>יש כללים מיוחדים בליגה</b></>}
        </span>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={{ border: 'none', background: 'none', color: '#a04c00', fontWeight: 800, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>ⓘ חוקים</button>
      </div>
      {open && (
        <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border, #eef0f3)', fontSize: 'var(--fs-xs)', lineHeight: 1.7 }}>
          ✅ בול = 3 נק׳ · כיוון = 1 נק׳ (או לפי היחס)
          {lines.map((l) => <div key={l}>{l}</div>)}
          {rules.boost && <div style={{ color: 'var(--text-3, #5f6670)' }}>אפשר לבחור מראש, גם לפני שהימרת. את הבוסט אפשר להעביר עד שמשחק הבוסט מתחיל, ורק למשחק שעוד לא התחיל</div>}
        </div>
      )}
    </div>
  );
}

// הכפתור במשחק. on - זה משחק הבוסט. אפשר גם על משחק שעוד לא הימרו עליו
export function BoostPill({ on, multiplier, onClick, busy }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} aria-pressed={on} aria-label={on ? 'ביטול הבוסט על המשחק' : 'בוסט על המשחק'} style={{
      border: `1.5px solid ${on ? BOOST : 'var(--border, #e2e5ea)'}`, background: on ? BOOST : 'var(--surface, #fff)',
      color: on ? '#fff' : '#a04c00', borderRadius: 999, padding: '1px 8px',
      fontSize: 'var(--fs-xs)', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', opacity: busy ? 0.6 : 1
    }}>
      🚀 {on ? `×${multiplier}` : 'בוסט'}
    </button>
  );
}

const tag = (bg, fg) => ({ display: 'inline-block', background: bg, color: fg, borderRadius: 6, padding: '0 5px', fontSize: 'var(--fs-xs)', fontWeight: 800, marginInlineStart: 4, whiteSpace: 'nowrap', textShadow: 'none' });

// תגית ליד הימור שהיה עליו בוסט (×2), או ליד שחקן בטבלה השבועית (+4 מהבוסט)
export function BoostTag({ multiplier, gain }) {
  return (
    <span title={gain ? 'נקודות שהבוסט הוסיף' : 'משחק בוסט'} style={tag('#fff1e3', '#a04c00')}>
      🚀{gain ? ` +${gain}` : multiplier ? ` ×${multiplier}` : ''}
    </span>
  );
}

// 🎯 בול במשחק שערים (כלל ליגה) - כשהכלל באמת נתן את הנקודות הנוספות
export const bigExactHit = (rules, prediction, result, odds) => {
  if (!rules?.bigExact || !prediction || !result || result.team1Goals == null) return false;
  if (odds && (odds.homeWin || odds.draw || odds.awayWin)) return false;
  const exact = Number(prediction.team1Goals) === Number(result.team1Goals) && Number(prediction.team2Goals) === Number(result.team2Goals);
  return exact && Number(result.team1Goals) + Number(result.team2Goals) >= rules.bigExact.minGoals;
};
export function BigExactTag({ rules, short }) {
  return (
    <span title={`בול במשחק עם ${rules.bigExact.minGoals}+ שערים = ${rules.bigExact.points} נק׳`} style={tag('#f1eafb', '#6b3fa0')}>
      🎯{short ? '' : ` בול ${rules.bigExact.minGoals}+ שערים`}
    </span>
  );
}

// 🐺 נגד הזרם (כלל ליגה): היחיד שהימר על ניצחון של קבוצה, כשלפחות 3 אחרים
// הימרו נגדה. אותו חישוב כמו loneWolfKeys בשרת (backend/services/scoring.js).
// מחזיר Set של "userId:matchId"
const sideOf = (p) => (p.team1Goals > p.team2Goals ? 'home' : p.team1Goals < p.team2Goals ? 'away' : 'draw');
export const loneWolfSet = (bets, counted = () => true) => {
  const byMatch = new Map();
  for (const b of bets || []) {
    const p = b && !b.hidden && b.prediction;
    if (!p || p.team1Goals == null || p.team2Goals == null) continue;
    const uid = String(b.userId?._id || b.userId);
    if (!counted(uid, b)) continue;
    const mid = String(b.matchId?._id || b.matchId);
    if (!byMatch.has(mid)) byMatch.set(mid, []);
    byMatch.get(mid).push({ uid, side: sideOf({ team1Goals: Number(p.team1Goals), team2Goals: Number(p.team2Goals) }) });
  }
  const out = new Set();
  for (const [mid, list] of byMatch) {
    if (list.length < 4) continue;
    for (const side of ['home', 'away']) {
      const w = list.filter((x) => x.side === side);
      if (w.length === 1) out.add(`${w[0].uid}:${mid}`);
    }
  }
  return out;
};
// התגית: לפני תוצאה - "היחיד על הקבוצה"; אחרי - רק אם הקבוצה ניצחה (+בונוס)
export const loneWolfShown = (rules, prediction, result) => {
  if (!rules?.contrarian || !prediction) return false;
  if (!result || result.team1Goals == null || result.team1Goals === undefined) return true;
  return sideOf(prediction) === sideOf(result);
};
export function LoneWolfTag({ rules, short, won }) {
  return (
    <span title={`נגד הזרם: היחיד שהימר על הקבוצה הזו${won ? ` · +${rules.contrarian.points}` : ''}`} style={tag('#e8f0ff', '#1f4fa8')}>
      🐺{short ? (won ? ` +${rules.contrarian.points}` : '') : ` נגד הזרם${won ? ` +${rules.contrarian.points}` : ''}`}
    </span>
  );
}
