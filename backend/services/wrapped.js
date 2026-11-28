// Gamball Wrapped: הסיכום האישי של חודש או עונה (StoryViewer באפליקציה).
// טהור: מקבל שבועות, משחקים והימורים של כל השחקנים בתקופה, ומחזיר את
// הנתונים של שחקן אחד - כמה בולים ונקודות, מקום, הקבוצה שהכי עבדה לו
// (ופחות), "תואר" לעונה, ומאזן מול McCannkey.
const { calculateMatchPoints } = require('./scoring');
const { normalizeTeamName } = require('../utils/teamNormalizer');

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const hasResult = (m) => m && m.result && m.result.team1Goals != null && m.result.team2Goals != null;
const outcome = (a, b) => (a > b ? 'home' : a < b ? 'away' : 'draw');
const MIN_TEAM_GAMES = 3;

const TITLES = [
  { key: 'exactDraws', min: 2, title: 'מלך התיקו 🤝', line: (v) => `ניחשת ${v} תיקו מדויקים - הכי הרבה בליגה` },
  { key: 'exacts', min: 2, title: 'הצלף 🎯', line: (v) => `${v} בולים - אף אחד לא פגע יותר ממך` },
  { key: 'underdogs', min: 2, title: 'צייד האנדרדוג 🐺', line: (v) => `${v} פעמים צדקת כשכולם הימרו על הפייבוריטית` },
  { key: 'directions', min: 3, title: 'מכונת הכיוונים 🧭', line: (v) => `${v} כיוונים נכונים - הכי הרבה בליגה` },
  { key: 'bets', min: 3, title: 'הקבוע 📅', line: (v) => `הימרת על ${v} משחקים - אף אחד לא הימר יותר` }
];

/**
 * @param matches [{ _id, weekId, team1, team2, result, odds }]
 * @param bets    [{ userId, matchId, weekId, prediction, points }] - של כל השחקנים
 * @param users   [{ _id, name, role }] - שחקנים ו-McCannkey
 */
const buildWrapped = ({ matches = [], bets = [], users = [], userId }) => {
  const me = String(userId);
  const byMatch = new Map(matches.map((m) => [String(m._id), m]));
  const role = new Map(users.map((u) => [String(u._id), u.role]));
  const stats = new Map();
  const weekPts = new Map(); // `${uid}|${week}` -> נקודות
  const myTeams = new Map();
  const st = (id) => {
    if (!stats.has(id)) stats.set(id, { points: 0, exacts: 0, directions: 0, bets: 0, exactDraws: 0, underdogs: 0 });
    return stats.get(id);
  };

  for (const b of bets) {
    const uid = String(b.userId?._id || b.userId);
    const r = role.get(uid);
    if (!r || r === 'admin') continue;
    const m = byMatch.get(String(b.matchId?._id || b.matchId));
    if (!hasResult(m) || !b.prediction) continue;
    const p = b.prediction, res = m.result;
    const pts = b.points != null ? Number(b.points) : calculateMatchPoints(p, res, m.odds);
    const wk = `${uid}|${String(m.weekId)}`;
    weekPts.set(wk, (weekPts.get(wk) || 0) + pts);
    if (r === 'bot') continue;
    const s = st(uid);
    const exact = p.team1Goals === res.team1Goals && p.team2Goals === res.team2Goals;
    const dir = outcome(p.team1Goals, p.team2Goals) === outcome(res.team1Goals, res.team2Goals);
    s.points += pts; s.bets++;
    if (exact) s.exacts++;
    if (dir) s.directions++;
    if (exact && res.team1Goals === res.team2Goals) s.exactDraws++;
    // אנדרדוג: צדק בכיוון כשהיחס לתוצאה שקרתה 3 ומעלה
    const o = m.odds || {};
    const odd = { home: o.homeWin, draw: o.draw, away: o.awayWin }[outcome(res.team1Goals, res.team2Goals)];
    if (dir && odd >= 3) s.underdogs++;
    if (uid === me) {
      for (const team of [m.team1, m.team2]) {
        const t = normalizeTeamName(team) || team;
        const cur = myTeams.get(t) || { name: t, n: 0, hit: 0 };
        cur.n++; if (dir) cur.hit++;
        myTeams.set(t, cur);
      }
    }
  }

  const mine = stats.get(me);
  if (!mine || !mine.bets) return null;
  const players = [...stats.entries()].map(([id, s]) => ({ id, ...s, points: round1(s.points) }));
  const rank = 1 + players.filter((x) => x.points > round1(mine.points)).length;
  const fewerExacts = players.filter((x) => x.id !== me && x.exacts < mine.exacts).length;
  const others = players.length - 1;

  // הקבוצה שהכי עבדה לי (ופחות) - מינימום משחקים כדי שזה יהיה אמיתי
  const teams = [...myTeams.values()].filter((t) => t.n >= MIN_TEAM_GAMES)
    .map((t) => ({ ...t, pct: Math.round((t.hit / t.n) * 100) }));
  const best = [...teams].sort((a, b) => b.pct - a.pct || b.n - a.n)[0] || null;
  const worst = teams.length > 1 ? [...teams].sort((a, b) => a.pct - b.pct || b.n - a.n)[0] : null;

  // תואר: הראשון ברשימה שבו אני (גם בתיקו) הכי גבוה בליגה
  let title = null;
  for (const t of TITLES) {
    const v = mine[t.key];
    if (v < t.min) continue;
    if (players.every((x) => x[t.key] <= v)) { title = { title: t.title, line: t.line(v) }; break; }
  }
  if (!title) title = { title: 'לב של אלוף 💪', line: `${mine.bets} הימורים, ${mine.directions} כיוונים נכונים - ממשיכים!` };

  // מול McCannkey: בכמה שבועות קיבלתי יותר ממנו
  const botId = [...role.entries()].find(([, r]) => r === 'bot')?.[0];
  let vsBot = null;
  if (botId) {
    const weeks = new Set([...weekPts.keys()].filter((k) => k.startsWith(`${me}|`)).map((k) => k.split('|')[1]));
    let won = 0, lost = 0;
    for (const w of weeks) {
      const a = round1(weekPts.get(`${me}|${w}`) || 0), b = round1(weekPts.get(`${botId}|${w}`) || 0);
      if (!weekPts.has(`${botId}|${w}`)) continue;
      if (a > b) won++; else if (a < b) lost++;
    }
    if (won + lost > 0) vsBot = { won, lost };
  }

  return {
    points: round1(mine.points),
    exacts: mine.exacts,
    directions: mine.directions,
    bets: mine.bets,
    accuracy: Math.round((mine.directions / mine.bets) * 100),
    rank,
    of: players.length,
    exactsBetterThanPct: others > 0 ? Math.round((fewerExacts / others) * 100) : null,
    bestTeam: best,
    worstTeam: worst && best && worst.name !== best.name ? worst : null,
    title,
    vsBot
  };
};

module.exports = { buildWrapped, TITLES };
