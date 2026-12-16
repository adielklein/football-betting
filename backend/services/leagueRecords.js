// שיאים וסטטיסטיקה של ליגה פרטית, לתמונת המצב של רובוגול (goliAgent.js).
//
// "בול" = ניחוש מדויק של התוצאה. הספירה על כל ההיסטוריה של הליגה, רק
// משחקים שיש להם תוצאה, ורק שחקנים (בלי מנהל ראשי ובוט) - כמו הטבלה.
// computeRecords טהורה (נבדקת ב-leagueRecords.test.js); loadRecords שולפת.

const MAX_LIST = 10;

/**
 * @param rows  [{ userId, weekId, exact, points, bets }] - שורה לשחקן בשבוע
 * @param weeks [{ _id, name, season, createdAt }] מהישן לחדש
 * @param names Map(userId -> name) - רק השחקנים שנספרים
 */
function computeRecords(rows, weeks, names) {
  const weekById = new Map(weeks.map((w, i) => [String(w._id), { ...w, idx: i }]));
  const list = rows
    .filter((r) => names.has(String(r.userId)) && weekById.has(String(r.weekId)))
    .map((r) => ({ ...r, userId: String(r.userId), week: weekById.get(String(r.weekId)) }));
  if (!list.length) return null;

  const weeksPlayed = new Set(list.map((r) => String(r.weekId))).size;
  const byExact = [...list].sort((a, b) => b.exact - a.exact || b.week.idx - a.week.idx);
  const byPoints = [...list].sort((a, b) => b.points - a.points || b.week.idx - a.week.idx);

  // כמה פעמים הושג כל מספר בולים בשבוע (3 ומעלה)
  const dist = new Map();
  for (const r of list) if (r.exact >= 3) dist.set(r.exact, (dist.get(r.exact) || 0) + 1);

  const players = new Map();
  for (const r of list) {
    const p = players.get(r.userId) || { userId: r.userId, exact: 0, points: 0, bets: 0, weeks: 0, best: null };
    p.exact += r.exact; p.points += r.points; p.bets += r.bets; p.weeks++;
    if (!p.best || r.exact > p.best.exact) p.best = r;
    players.set(r.userId, p);
  }

  const last = weeks.filter((w) => list.some((r) => String(r.weekId) === String(w._id))).pop();
  const lastRows = last ? list.filter((r) => String(r.weekId) === String(last._id)).sort((a, b) => b.exact - a.exact) : [];

  return {
    weeksPlayed,
    topExact: byExact.slice(0, MAX_LIST).filter((r) => r.exact > 0),
    topPoints: byPoints.slice(0, 5),
    dist: [...dist.entries()].sort((a, b) => b[0] - a[0]),
    players: [...players.values()].sort((a, b) => b.exact - a.exact),
    last: last ? { week: last, rows: lastRows } : null
  };
}

const r1 = (n) => Math.round((n || 0) * 10) / 10;
const wk = (w) => `"${w.name}"${w.season ? ` (${w.season})` : ''}`;

function recordsText(rec, names) {
  if (!rec) return 'שיאים: אין עדיין שבועות עם תוצאות.';
  const n = (id) => names.get(String(id)) || 'שחקן';
  const out = [`שיאים וסטטיסטיקה (כל ההיסטוריה של הליגה: ${rec.weeksPlayed} שבועות עם תוצאות. "בול" = ניחוש תוצאה מדויקת):`];
  out.push('- הכי הרבה בולים בשבוע אחד: ' + (rec.topExact.map((r) => `${n(r.userId)} ${r.exact} ב${wk(r.week)}`).join(' · ') || 'אין'));
  if (rec.dist.length) out.push('- כמה פעמים שחקן עשה בשבוע: ' + rec.dist.map(([k, c]) => `${k} בולים - ${c === 1 ? 'פעם אחת' : `${c} פעמים`}`).join(' · '));
  out.push('- הכי הרבה נקודות בשבוע אחד: ' + rec.topPoints.map((r) => `${n(r.userId)} ${r1(r.points)} ב${wk(r.week)}`).join(' · '));
  if (rec.last) out.push(`- בולים בשבוע האחרון עם תוצאות ${wk(rec.last.week)}: ` + (rec.last.rows.filter((r) => r.exact > 0).map((r) => `${n(r.userId)} ${r.exact}`).join(' · ') || 'אף אחד'));
  out.push('- לכל שחקן (בולים בסך הכל · שיא בשבוע · שבועות ששיחק · נקודות בסך הכל):');
  for (const p of rec.players) out.push(`    ${n(p.userId)}: ${p.exact} בולים · שיא ${p.best.exact} · ${p.weeks} שבועות · ${r1(p.points)} נק'`);
  return out.join('\n');
}

async function loadRecords(leagueId) {
  const Week = require('../models/Week');
  const Bet = require('../models/Bet');
  const User = require('../models/User');
  const { memberIds } = require('./leagueScope');

  const [weeks, members] = await Promise.all([
    Week.find({ privateLeagueId: leagueId }, 'name season createdAt').sort({ createdAt: 1 }).lean(),
    memberIds(leagueId)
  ]);
  if (!weeks.length) return 'שיאים: אין עדיין שבועות.';
  const [users, rows] = await Promise.all([
    User.find({ _id: { $in: members }, role: { $nin: ['admin', 'bot'] } }, 'name').lean(),
    Bet.aggregate([
      { $match: { weekId: { $in: weeks.map((w) => w._id) } } },
      { $lookup: { from: 'matches', localField: 'matchId', foreignField: '_id', as: 'm' } },
      { $unwind: '$m' },
      { $match: { 'm.result.team1Goals': { $ne: null }, 'm.result.team2Goals': { $ne: null } } },
      { $group: {
        _id: { u: '$userId', w: '$weekId' },
        bets: { $sum: 1 },
        points: { $sum: { $ifNull: ['$points', 0] } },
        exact: { $sum: { $cond: [{ $and: [
          { $eq: ['$prediction.team1Goals', '$m.result.team1Goals'] },
          { $eq: ['$prediction.team2Goals', '$m.result.team2Goals'] }
        ] }, 1, 0] } }
      } }
    ])
  ]);
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  const rec = computeRecords(rows.map((r) => ({ userId: r._id.u, weekId: r._id.w, bets: r.bets, points: r.points, exact: r.exact })), weeks, names);
  return recordsText(rec, names);
}

module.exports = { computeRecords, recordsText, loadRecords };
