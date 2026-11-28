// ניקוד "אם זה נגמר עכשיו": אותה נוסחה בדיוק כמו בשרת (backend/services/scoring.js).
// בלי יחסים: בול = 3, כיוון = 1. עם יחסים: בול = היחס × 2/3, כיוון = היחס / 3
// (מעוגל לעשירית). היחס הוא של התוצאה שקרתה, לא של מה שנוחש.

const outcomeOf = (a, b) => (a > b ? 'home' : a < b ? 'away' : 'draw');
const round1 = (n) => Math.round(n * 10) / 10;
const num = (v) => (v === undefined || v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export const matchPoints = (prediction, result, odds) => {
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

// מה גולי אומר כשנכנס גול במשחק שהימרת עליו
export const goalLine = ({ scorer, status }) => {
  if (status === 'exact') return { mood: 'celebrate', text: `גול ל${scorer}! אתה על בול 🎯` };
  if (status === 'direction') return { mood: 'idle', text: `גול ל${scorer}! כיוון נכון 👍` };
  return { mood: 'sad', text: `גול ל${scorer}... כרגע זה לא בכיוון שלך 😬` };
};
