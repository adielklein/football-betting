// 🏛️ היכל התהילה של ליגה: אלופי העונות והחודשים, ספירת תארים, ושיאים.
//
// אותם כללים כמו בטבלה (Leaderboard.js), כדי שהאלוף כאן יהיה מי שהיה
// ראשון שם:
//   - רק שבועות פעילים. חודש = week.month (או חודש היצירה), עונה = week.season
//   - שחקן שהוחרג מחודש לא נספר בחודש הזה (וגם לא בעונה, על השבועות שלו)
//   - בלי מנהלים ובלי McCannkey
//   - תיקו בראש = שני אלופים
// החודש והעונה הנוכחיים (של השבוע הפעיל האחרון) עוד רצים: מוצגים כ"מוביל".
//
// buildHall טהורה ונבדקת ב-hallOfFame.test.js; loadHall שולפת מהמסד.
const DEFAULT_SEASON = '2025-26';
const NEW_DAYS = 7;
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const monthOf = (w) => w.month || new Date(w.createdAt).getMonth() + 1;
const seasonOf = (w) => w.season || DEFAULT_SEASON;
const hasResult = (m) => m && m.result && m.result.team1Goals != null && m.result.team2Goals != null;
const dir = (a, b) => (a > b ? 1 : a < b ? -1 : 0);
// סדר כרונולוגי של חודשים בעונה: יולי עד יוני
const monthOrder = (m) => (m >= 7 ? m - 7 : m + 5);
const periodKey = (season, month) => `${season}:${month}`;

// טבלה מסכומים: [{ userId, points }] מהגבוה לנמוך, ומי בראש (כולל תיקו)
const ranked = (totals) => {
  const rows = [...totals.entries()].map(([userId, points]) => ({ userId, points: round1(points) }))
    .sort((a, b) => b.points - a.points);
  if (!rows.length || rows[0].points <= 0) return null;
  const top = rows[0].points;
  const winners = rows.filter((r) => r.points === top).map((r) => r.userId);
  const second = rows.find((r) => r.points < top);
  return { winners, points: top, gap: second ? round1(top - second.points) : null, podium: rows.slice(0, 3) };
};

/**
 * @param weeks      [{ _id, name, month, season, createdAt, active, scoresCalculatedAt }]
 * @param scores     [{ userId, weekId, weeklyScore }]
 * @param exclusions [{ userId, month, season }]
 * @param players    Set של מזהי שחקנים שנספרים (בלי מנהלים ובוט)
 * @param bets       [{ userId, weekId, prediction, points, match: { team1, team2, result, fullDate, createdAt } }]
 */
function buildHall({ weeks = [], scores = [], exclusions = [], players = new Set(), bets = [], now = new Date() }) {
  const active = weeks.filter((w) => w && w.active);
  if (!active.length) return null;
  const weekById = new Map(active.map((w) => [String(w._id), w]));
  const latest = [...active].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  const cur = { season: seasonOf(latest), month: monthOf(latest) };
  const excluded = new Set(exclusions.map((e) => `${String(e.userId)}|${periodKey(e.season, e.month)}`));
  const counts = (uid, w) => players.has(uid) && !excluded.has(`${uid}|${periodKey(seasonOf(w), monthOf(w))}`);

  // סכומים לחודש ולעונה
  const monthTotals = new Map(); // period -> Map(uid -> pts)
  const seasonTotals = new Map();
  const weekRows = []; // שיא שבוע
  for (const s of scores) {
    const uid = String(s.userId);
    const w = weekById.get(String(s.weekId));
    if (!w || !counts(uid, w)) continue;
    const pk = periodKey(seasonOf(w), monthOf(w));
    if (!monthTotals.has(pk)) monthTotals.set(pk, new Map());
    const mt = monthTotals.get(pk);
    mt.set(uid, (mt.get(uid) || 0) + (s.weeklyScore || 0));
    const sk = seasonOf(w);
    if (!seasonTotals.has(sk)) seasonTotals.set(sk, new Map());
    const st = seasonTotals.get(sk);
    st.set(uid, (st.get(uid) || 0) + (s.weeklyScore || 0));
    if ((s.weeklyScore || 0) > 0) weekRows.push({ userId: uid, value: round1(s.weeklyScore), week: w });
  }

  // חודשים - מהחדש לישן
  const months = [...monthTotals.entries()].map(([pk, totals]) => {
    const [season, m] = pk.split(':');
    const month = Number(m);
    const r = ranked(totals);
    return r && { season, month, current: season === cur.season && month === cur.month, ...r };
  }).filter(Boolean)
    .sort((a, b) => (a.season === b.season ? monthOrder(b.month) - monthOrder(a.month) : b.season.localeCompare(a.season)));

  const seasons = [...seasonTotals.entries()].map(([season, totals]) => {
    const r = ranked(totals);
    return r && { season, current: season === cur.season, ...r };
  }).filter(Boolean).sort((a, b) => b.season.localeCompare(a.season));

  // ארון התארים - רק תארים שהוכרעו
  const cabinet = new Map();
  const shelf = (uid) => {
    if (!cabinet.has(uid)) cabinet.set(uid, { userId: uid, seasons: 0, months: 0 });
    return cabinet.get(uid);
  };
  for (const s of seasons) if (!s.current) s.winners.forEach((u) => { shelf(u).seasons++; });
  for (const m of months) if (!m.current) m.winners.forEach((u) => { shelf(u).months++; });
  const titles = [...cabinet.values()].sort((a, b) => b.seasons - a.seasons || b.months - a.months);

  // ── שיאים ──
  const isNew = (at) => at && now - new Date(at) < NEW_DAYS * 86400000;
  const best = (rows) => {
    if (!rows.length) return null;
    const top = Math.max(...rows.map((r) => r.value));
    if (!(top > 0)) return null;
    // תיקו בשיא: הראשון שהגיע אליו מחזיק בו
    const holders = rows.filter((r) => r.value === top).sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0));
    return { ...holders[0], value: top, others: holders.length - 1 };
  };
  const weekAt = (w) => w.scoresCalculatedAt || w.createdAt;
  const records = [];
  const push = (key, r) => { if (r) records.push({ key, ...r, isNew: isNew(r.at) }); };

  push('weekPoints', best(weekRows.map((r) => ({ userId: r.userId, value: r.value, at: weekAt(r.week), week: r.week.name, season: seasonOf(r.week) }))));

  // בולים: לשבוע, לעונה, הבול הכי שווה, ורצפים
  const exactWeek = new Map();
  const exactSeason = new Map();
  const exactBets = [];
  const byUser = new Map();
  for (const b of bets) {
    const uid = String(b.userId);
    const w = weekById.get(String(b.weekId));
    const m = b.match;
    if (!w || !players.has(uid) || !hasResult(m) || !b.prediction) continue;
    const p = b.prediction, r = m.result;
    const exact = p.team1Goals === r.team1Goals && p.team2Goals === r.team2Goals;
    const hit = exact || dir(p.team1Goals, p.team2Goals) === dir(r.team1Goals, r.team2Goals);
    const at = m.fullDate || m.createdAt;
    if (!byUser.has(uid)) byUser.set(uid, []);
    byUser.get(uid).push({ exact, hit, t: new Date(at || 0).getTime(), at });
    if (!exact) continue;
    const wk = `${uid}|${String(w._id)}`;
    const e = exactWeek.get(wk) || { userId: uid, value: 0, at: weekAt(w), week: w.name, season: seasonOf(w) };
    e.value++; exactWeek.set(wk, e);
    const sk = `${uid}|${seasonOf(w)}`;
    const es = exactSeason.get(sk) || { userId: uid, value: 0, at, season: seasonOf(w) };
    es.value++; if (new Date(at) > new Date(es.at || 0)) es.at = at; exactSeason.set(sk, es);
    exactBets.push({ userId: uid, value: round1(b.points), at, week: w.name, season: seasonOf(w), match: { team1: m.team1, team2: m.team2, team1Goals: r.team1Goals, team2Goals: r.team2Goals } });
  }
  push('weekExact', best([...exactWeek.values()]));

  const monthRows = [];
  for (const [pk, totals] of monthTotals) {
    const [season, mm] = pk.split(':');
    if (season === cur.season && Number(mm) === cur.month) continue; // חודש שעוד רץ
    for (const [uid, pts] of totals) monthRows.push({ userId: uid, value: round1(pts), season, month: Number(mm) });
  }
  push('monthPoints', best(monthRows));

  const hitRows = [];
  const exactRunRows = [];
  for (const [uid, list] of byUser) {
    list.sort((a, b) => a.t - b.t);
    let hit = 0, ex = 0, bestHit = null, bestEx = null;
    for (const x of list) {
      hit = x.hit ? hit + 1 : 0;
      ex = x.exact ? ex + 1 : 0;
      if (hit && (!bestHit || hit > bestHit.value)) bestHit = { userId: uid, value: hit, at: x.at };
      if (ex && (!bestEx || ex > bestEx.value)) bestEx = { userId: uid, value: ex, at: x.at };
    }
    if (bestHit) hitRows.push(bestHit);
    if (bestEx) exactRunRows.push(bestEx);
  }
  push('hitStreak', best(hitRows));
  const exRun = best(exactRunRows);
  if (exRun && exRun.value >= 2) push('exactStreak', exRun);
  push('bestExact', best(exactBets));
  push('seasonExact', best([...exactSeason.values()]));

  return { current: cur, seasons, months, titles, records };
}

const cache = new Map();
const TTL_MS = 5 * 60 * 1000;

async function loadHall(scope, { fresh = false } = {}) {
  const key = String(scope.cacheKey);
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.data;
  const Week = require('../models/Week');
  const Score = require('../models/Score');
  const Bet = require('../models/Bet');
  const User = require('../models/User');
  const MonthExclusion = require('../models/MonthExclusion');

  const weeks = await Week.find({ ...scope.weekFilter, active: true }, 'name month season createdAt active scoresCalculatedAt').lean();
  const weekIds = weeks.map((w) => w._id);
  const [scores, exclusions, bets] = await Promise.all([
    Score.find({ weekId: { $in: weekIds } }, 'userId weekId weeklyScore').lean(),
    MonthExclusion.find(scope.weekFilter, 'userId month season').lean(),
    Bet.find({ weekId: { $in: weekIds } }, 'userId weekId matchId prediction points').populate('matchId', 'team1 team2 result fullDate createdAt').lean()
  ]);
  // גם מי שעזב את הליגה נשאר בהיסטוריה - רק משתמשים שנמחקו, מנהלים והבוט לא
  const ids = [...new Set(scores.map((s) => String(s.userId)))];
  const users = await User.find({ _id: { $in: ids }, role: { $nin: ['admin', 'bot'] } }, 'name').lean();
  const players = new Set(users.map((u) => String(u._id)));
  const hall = buildHall({ weeks, scores, exclusions, players, bets: bets.map((b) => ({ ...b, match: b.matchId })) });
  const data = hall && { ...hall, names: Object.fromEntries(users.map((u) => [String(u._id), u.name])) };
  cache.set(key, { at: Date.now(), data });
  return data;
}

module.exports = { buildHall, loadHall };
