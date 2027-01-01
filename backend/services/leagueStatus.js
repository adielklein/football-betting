// 📊 מצב הליגה - הלשונית הראשונה במסך הניהול של מנהל ליגה.
// במבט אחד: מי עוד לא הימר על משחקים פתוחים, מי לא שילם החודש, מי לא נכנס
// לאפליקציה הרבה זמן, ומה מחכה למנהל (משחקים בלי תוצאה, תשלומים לאישור).
// רק קריאה - שום דבר לא נשלח מכאן.
const IDLE_DAYS = 14;
const RESULT_GRACE_MS = 3 * 60 * 60 * 1000; // משחק נגמר בערך שלוש שעות אחרי הפתיחה
const DAY = 86400000;

const hasResult = (m) => m && m.result && m.result.team1Goals != null && m.result.team2Goals != null;

/**
 * @param week       השבוע הפתוח (או null) עם matches
 * @param players    [{ _id, name }] - חברי הליגה בלי מנהל ראשי ובוט
 * @param excluded   Set של מוחרגים מהחודש של השבוע
 * @param bets       [{ userId, matchId }] של השבוע
 * @param lastSeen   Map(userId -> Date)
 * @param pay        { link, unpaid:[{_id,name}], pending:[{userId,name,reportedAt}] } או null
 * @param noResult   [{ weekId, weekName, team1, team2, fullDate }]
 */
function buildStatus({ week = null, players = [], excluded = new Set(), bets = [], lastSeen = new Map(), pay = null, noResult = [], now = new Date() }) {
  const { isMatchOpen } = require('./betLock');
  const { canNotify } = require('./pendingBettors');
  let betting = null;
  if (week) {
    const matches = week.matches || [];
    const open = matches.filter((m) => isMatchOpen(week, m, matches, now.getTime()));
    const ids = new Set(open.map((m) => String(m._id)));
    const placed = new Map();
    for (const b of bets) {
      const mid = String(b.matchId);
      if (!ids.has(mid)) continue;
      const uid = String(b.userId);
      if (!placed.has(uid)) placed.set(uid, new Set());
      placed.get(uid).add(mid);
    }
    const inPlay = players.filter((p) => !excluded.has(String(p._id)));
    const counted = inPlay
      .map((p) => ({ userId: String(p._id), name: p.name, missing: ids.size - (placed.get(String(p._id))?.size || 0), canNotify: canNotify(p) }))
      .sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name, 'he'));
    const missing = counted.filter((p) => p.missing > 0);
    const locks = open.map((m) => require('./betLock').matchLockAt(week, m, matches)).filter((t) => t != null);
    betting = {
      weekId: String(week._id), weekName: week.name, openMatches: ids.size,
      nextLock: locks.length ? new Date(Math.min(...locks)) : null,
      players: inPlay.length, missing, done: ids.size ? inPlay.length - missing.length : 0,
      // מי הימר על הכל (שמות בלבד, בלי ההימור עצמו)
      complete: ids.size ? counted.filter((p) => p.missing <= 0).map(({ userId, name }) => ({ userId, name })) : []
    };
  }

  const idle = players.map((p) => {
    const at = lastSeen.get(String(p._id));
    return { userId: String(p._id), name: p.name, days: at ? Math.floor((now - new Date(at)) / DAY) : null };
  }).filter((p) => p.days == null || p.days >= IDLE_DAYS)
    .sort((a, b) => (b.days ?? 1e9) - (a.days ?? 1e9));

  return {
    betting,
    pay: pay && pay.link ? {
      unpaid: pay.unpaid.map((u) => ({ userId: String(u._id), name: u.name })),
      pending: pay.pending
    } : null,
    idle,
    idleDays: IDLE_DAYS,
    noResult,
    players: players.length
  };
}

async function loadStatus(leagueId, now = new Date()) {
  const Week = require('../models/Week');
  const Match = require('../models/Match');
  const Bet = require('../models/Bet');
  const User = require('../models/User');
  const Membership = require('../models/Membership');
  const MonthExclusion = require('../models/MonthExclusion');
  const ActivityLog = require('../models/ActivityLog');
  const PrivateLeague = require('../models/PrivateLeague');
  const Payment = require('../models/Payment');
  const { monthKey } = require('./payments');
  const { unpaidIds } = require('./payReminder');
  const { isMatchOpen } = require('./betLock');

  const [lg, memberIds, weeks] = await Promise.all([
    PrivateLeague.findById(leagueId, 'payLink lastNudgeAt').lean(),
    Membership.find({ privateLeagueId: leagueId, active: true }).distinct('userId'),
    Week.find({ privateLeagueId: leagueId, active: true }, 'name month season lockTime lockMode locked firstLockAt active createdAt').sort({ createdAt: -1 }).limit(6).lean()
  ]);
  const players = await User.find({ _id: { $in: memberIds }, role: { $nin: ['admin', 'bot'] } }, 'name pushSettings').lean();
  const matches = await Match.find({ weekId: { $in: weeks.map((w) => w._id) } }, 'weekId team1 team2 fullDate result postponed').lean();
  const byWeek = new Map(weeks.map((w) => [String(w._id), { ...w, matches: [] }]));
  for (const m of matches) byWeek.get(String(m.weekId))?.matches.push(m);

  // השבוע הפתוח: החדש ביותר שיש בו משחק שאפשר עוד להמר עליו
  const week = [...byWeek.values()].find((w) => w.matches.some((m) => isMatchOpen(w, m, w.matches, now.getTime()))) || null;

  const noResult = matches
    .filter((m) => !m.postponed && !hasResult(m) && m.fullDate && now - new Date(m.fullDate) > RESULT_GRACE_MS)
    .map((m) => ({ weekId: String(m.weekId), weekName: byWeek.get(String(m.weekId))?.name || '', team1: m.team1, team2: m.team2, fullDate: m.fullDate }));

  const ids = players.map((p) => p._id);
  const [excl, bets, seen, unpaid, pending] = await Promise.all([
    week ? MonthExclusion.find({ privateLeagueId: leagueId, month: week.month, season: week.season }, 'userId').lean() : [],
    week ? Bet.find({ weekId: week._id }, 'userId matchId').lean() : [],
    ActivityLog.aggregate([
      { $match: { userId: { $in: ids }, action: { $in: ['app_open', 'login', 'bet_new', 'bet_change'] } } },
      { $group: { _id: '$userId', at: { $max: '$createdAt' } } }
    ]),
    lg?.payLink ? unpaidIds(leagueId, monthKey(now)) : [],
    lg?.payLink ? Payment.find({ privateLeagueId: leagueId, month: monthKey(now), status: 'pending' }, 'userId reportedAt').lean() : []
  ]);
  const names = new Map(players.map((p) => [String(p._id), p.name]));
  const status = buildStatus({
    week, players, now, bets, noResult,
    excluded: new Set(excl.map((e) => String(e.userId))),
    lastSeen: new Map(seen.map((s) => [String(s._id), s.at])),
    pay: lg?.payLink ? {
      link: lg.payLink,
      unpaid,
      pending: pending.filter((p) => names.has(String(p.userId))).map((p) => ({ userId: String(p.userId), name: names.get(String(p.userId)), reportedAt: p.reportedAt }))
    } : null
  });
  // ממתי מנהל הליגה יכול לשלוח שוב תזכורת (null = עכשיו)
  if (status.betting) status.betting.nudgeNextAt = require('./nudgeLimit').nextAt(lg?.lastNudgeAt, now.getTime());
  return status;
}

module.exports = { buildStatus, loadStatus, IDLE_DAYS };
