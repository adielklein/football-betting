// סיפור השבוע: המסכים שמתחלפים אחרי שהניקוד של השבוע חושב (WeeklyStory).
// טהור: מקבל את ההימורים של השבוע (עם המשחקים והמשתמשים) ומחזיר רשימת מסכים.
import { matchPoints } from './livePoints.js';

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const hasResult = (m) => m && m.result && m.result.team1Goals != null && m.result.team2Goals != null;
const uidOf = (b) => String(b.userId?._id || b.userId || '');
const matchName = (m) => `${m.team1} - ${m.team2}`;
const score = (x) => `${x.team1Goals}-${x.team2Goals}`;

/**
 * @param bets   ההימורים של השבוע: { userId: {_id,name,role}, matchId: {team1,team2,result,odds}, prediction, points }
 * @param userId המשתמש
 * @returns { slides: [...], mine, rank, of } או null אם לא הימר
 */
export const buildWeeklyStory = ({ bets = [], userId, weekName = '' }) => {
  const me = String(userId);
  const totals = new Map();
  let bot = null;
  const mineBets = [];
  for (const b of bets) {
    const u = b.userId;
    if (!u || u.role === 'admin') continue;
    const pts = Number(b.points) || 0;
    if (u.role === 'bot') { bot = (bot || 0) + pts; continue; }
    totals.set(String(u._id), { name: u.name, pts: round1((totals.get(String(u._id))?.pts || 0) + pts) });
    if (String(u._id) === me && b.prediction && hasResult(b.matchId)) mineBets.push(b);
  }
  if (!mineBets.length) return null;

  const mine = totals.get(me)?.pts || 0;
  const table = [...totals.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.pts - a.pts);
  const rank = 1 + table.filter((r) => r.pts > mine).length;
  const of = table.length;
  const exactOf = (b) => b.prediction.team1Goals === b.matchId.result.team1Goals && b.prediction.team2Goals === b.matchId.result.team2Goals;
  const exacts = mineBets.filter(exactOf).length;

  const slides = [];
  // 1. סיכום
  slides.push({
    kind: 'total', theme: mine === 0 ? 'purple' : rank === 1 ? 'gold' : 'green',
    mood: mine === 0 ? 'sad' : 'celebrate', crown: rank === 1,
    title: mine === 0 ? 'שבוע קשה...' : rank === 1 ? 'ניצחת את השבוע! 🏆' : rank <= 3 ? 'שבוע מצוין!' : 'סיכום השבוע',
    big: String(round1(mine)), bigLabel: 'נקודות',
    lines: [
      `${weekName}${exacts ? ` · ${exacts === 1 ? 'בול אחד' : `${exacts} בולים`} 🎯` : ''}`,
      `מקום ${rank} מתוך ${of} השבוע`
    ]
  });

  // 2. ההימור הכי טוב (הכי הרבה נקודות)
  const best = [...mineBets].sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0))[0];
  if (best && (Number(best.points) || 0) > 0) {
    const ex = exactOf(best);
    const sameExact = ex ? bets.filter((b) => b.matchId && String(b.matchId._id) === String(best.matchId._id) && b.userId?.role !== 'bot'
      && b.prediction && b.prediction.team1Goals === best.matchId.result.team1Goals && b.prediction.team2Goals === best.matchId.result.team2Goals).length : 0;
    slides.push({
      kind: 'best', theme: 'green', mood: 'celebrate',
      title: 'ההימור הכי טוב שלך 🎯',
      sub: ex ? (sameExact === 1 ? 'הניחוש היחיד בליגה שפגע בול!' : 'בול מדויק') : 'כיוון נכון',
      match: matchName(best.matchId), score: score(best.prediction),
      chip: `${ex ? 'בול!' : 'כיוון'} +${round1(best.points)} נקודות`
    });
  }

  // 3. הפספוס הכי כואב: גול אחד מבול, הכי הרבה נקודות שהלכו לאיבוד
  let miss = null;
  for (const b of mineBets) {
    const r = b.matchId.result;
    const dist = Math.abs(b.prediction.team1Goals - r.team1Goals) + Math.abs(b.prediction.team2Goals - r.team2Goals);
    if (dist !== 1) continue;
    const lost = round1((matchPoints(r, r, b.matchId.odds) || 0) - (Number(b.points) || 0));
    if (lost > 0 && (!miss || lost > miss.lost)) miss = { b, lost };
  }
  if (miss) {
    slides.push({
      kind: 'miss', theme: 'purple', mood: 'sad',
      title: 'הפספוס הכי כואב 😩', sub: 'היית במרחק גול אחד מבול',
      match: matchName(miss.b.matchId), guess: score(miss.b.prediction), result: score(miss.b.matchId.result),
      note: `גול אחד עלה לך ${miss.lost} נקודות`
    });
  }

  // 4. הטבלה של השבוע: מי ניצח, ואיפה אני
  const winner = table[0];
  const lines = [];
  if (winner && winner.id !== me) lines.push(`בראש השבוע: ${winner.name} עם ${winner.pts} נקודות`);
  if (bot != null) {
    const b = round1(bot);
    lines.push(`🐒 McCannkey קיבל ${b} - ${mine > b ? 'ניצחת את המחשב!' : mine < b ? 'הפעם המחשב ניצח.' : 'תיקו עם המחשב.'}`);
  }
  if (mine === 0) lines.push('בשבוע הבא זה מתהפך 💪');
  slides.push({
    kind: 'rank', theme: 'orange', mood: rank <= 3 ? 'idle' : 'wave', crown: rank === 1,
    title: 'הטבלה של השבוע', big: String(rank), bigLabel: `מתוך ${of}`, lines
  });

  return { slides, mine, rank, of, exacts };
};
