// ניקוד "אם זה נגמר עכשיו": אותה נוסחה בדיוק כמו בשרת (backend/services/scoring.js).
// בלי יחסים: בול = 3, כיוון = 1. עם יחסים: בול = היחס × 2/3, כיוון = היחס / 3
// (מעוגל לעשירית). היחס הוא של התוצאה שקרתה, לא של מה שנוחש.

import { etHit } from './extraTime.js';

const outcomeOf = (a, b) => (a > b ? 'home' : a < b ? 'away' : 'draw');
const round1 = (n) => Math.round(n * 10) / 10;
const num = (v) => (v === undefined || v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

// rules/boost - כללי ליגה מיוחדים, כמו calculateBetPoints בשרת
export const matchPoints = (prediction, result, odds, { rules = null, boost = false, extraTime = null } = {}) => {
  const base = baseMatchPoints(prediction, result, odds);
  if (base === null || !rules) return base;
  let pts = base;
  const hasOdds = !!(odds && (odds.homeWin || odds.draw || odds.awayWin));
  const r1 = num(result.team1Goals), r2 = num(result.team2Goals);
  const exact = num(prediction.team1Goals) === r1 && num(prediction.team2Goals) === r2;
  if (rules.bigExact && exact && !hasOdds && r1 + r2 >= rules.bigExact.minGoals) pts = rules.bigExact.points;
  if (rules.boost && boost) pts = round1(pts * rules.boost.multiplier);
  // ⏳ הימור הארכה: בזמן ההארכה actual היא התוצאה כרגע
  if (rules.extraTime && etHit(prediction, extraTime, result.actual || result.finalScore)) pts = round1(pts + rules.extraTime.points);
  return pts;
};

const baseMatchPoints = (prediction, result, odds) => {
  if (!prediction || !result) return null;
  const p1 = num(prediction.team1Goals), p2 = num(prediction.team2Goals);
  const r1 = num(result.team1Goals), r2 = num(result.team2Goals);
  if (p1 === null || p2 === null || r1 === null || r2 === null) return null;
  const exact = p1 === r1 && p2 === r2;
  const direction = outcomeOf(p1, p2) === outcomeOf(r1, r2);
  const hasOdds = !!(odds && (odds.homeWin || odds.draw || odds.awayWin));
  if (!hasOdds) return exact ? 3 : direction ? 1 : 0;
  const res = outcomeOf(r1, r2);
  let odd = 1;
  if (res === 'home' && odds.homeWin) odd = odds.homeWin;
  else if (res === 'draw' && odds.draw) odd = odds.draw;
  else if (res === 'away' && odds.awayWin) odd = odds.awayWin;
  if (exact) return round1((odd * 2) / 3);
  if (direction) return round1(odd / 3);
  return 0;
};

// מה גולי אומר כשנכנס גול במשחק שהימרת עליו. היריבה בסוגריים - כשכמה
// משחקים מתנהלים במקביל, ברור על איזה משחק מדובר
export const goalLine = ({ scorer, other, status }) => {
  const g = other ? `גול ל${scorer} (מול ${other})` : `גול ל${scorer}`;
  if (status === 'exact') return { mood: 'celebrate', text: `${g}! ההימור שלך על בול 🎯` };
  if (status === 'direction') return { mood: 'idle', text: `${g}! כיוון נכון 👍` };
  return { mood: 'sad', text: `${g}... כרגע זה לא בכיוון שלך 😬` };
};

// התמונה הכוללת של כל המשחקים החיים: ההבעה של גולי והמשפט שלו
export const liveMood = (statuses = []) => {
  const exact = statuses.filter((x) => x === 'exact').length;
  const dir = statuses.filter((x) => x === 'direction').length;
  const miss = statuses.length - exact - dir;
  const parts = [];
  if (exact) parts.push(exact === 1 ? 'בול אחד' : `${exact} בולים`);
  if (dir) parts.push(dir === 1 ? (exact ? 'אחד בכיוון' : 'משחק אחד בכיוון') : `${dir} בכיוון`);
  // "ו" לפני מספר נכתב עם מקף: "5 בולים ו-3 בכיוון"
  const joined = parts.length > 1 ? `${parts[0]} ${/^\d/.test(parts[1]) ? 'ו-' : 'ו'}${parts[1]}` : parts[0];
  const line = parts.length ? `${joined} כרגע` : (miss === 1 ? 'כרגע זה לא בכיוון שלך' : 'כרגע אף הימור לא בכיוון');
  return { mood: exact ? 'celebrate' : dir ? 'idle' : 'sad', line, exact, dir, miss };
};

// כמה גולים באותה דקה במשחקים שהימרת עליהם - הודעה אחת במקום תור ארוך.
// goals: [{ scorer, other, status }]
export const goalsLine = (goals = []) => {
  if (goals.length === 1) return goalLine(goals[0]);
  const by = (st) => goals.filter((g) => g.status === st).map((g) => g.scorer);
  const ex = by('exact'), dir = by('direction'), miss = by('miss');
  const parts = [];
  if (ex.length) parts.push(`🎯 ${ex.join(', ')}`);
  if (dir.length) parts.push(`👍 ${dir.join(', ')}`);
  if (miss.length) parts.push(`😬 ${miss.join(', ')}`);
  return {
    mood: ex.length ? 'celebrate' : dir.length ? 'idle' : 'sad',
    text: `${goals.length} גולים במשחקים שלך! ${parts.join(' · ')}`
  };
};
