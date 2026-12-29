const express = require('express');
const router = express.Router();
const Bet = require('../models/Bet');
const Match = require('../models/Match');
const Score = require('../models/Score');
const Week = require('../models/Week');
const { normalizeTeamName } = require('../utils/teamNormalizer');
const { buildNearMissReport } = require('../services/nearMissReport');
const { buildLuckTable } = require('../services/luckTable');
const { buildCourageTable } = require('../services/courageTable');
const { buildParticipation } = require('../services/participation');
const { requireAdmin } = require('../middleware/requireAdmin');
const { buildWeeklyTimeline } = require('../services/weeklyTimeline');
const { buildBettingTwins } = require('../services/bettingTwins');
const { computeStreaks } = require('../services/streaks');
const User = require('../models/User');
const League = require('../models/League');
const MonthExclusion = require('../models/MonthExclusion');
const { sameTeam } = require('../utils/teamMatch');
const { goalsTendency, byLeague, teamBias, vsCrowd, rankHistory } = require('../services/playerInsights');

// GET /api/stats/wrapped/:userId?season=2026-27&month=11 - Gamball Wrapped:
// הסיכום האישי של חודש (עם month) או של כל העונה (services/wrapped.js)
router.get('/wrapped/:userId', async (req, res) => {
  try {
    const { buildWrapped } = require('../services/wrapped');
    const season = String(req.query.season || '');
    const month = req.query.month ? Number(req.query.month) : null;
    if (!season) return res.status(400).json({ message: 'חסרה עונה' });
    // רק הליגה של הבקשה (services/leagueScope)
    const { leagueFilter, playersFilter } = require('../services/leagueScope');
    const weeks = await Week.find({ season, ...(month ? { month } : {}), ...leagueFilter(req) }, '_id').lean();
    const weekIds = weeks.map((w) => w._id);
    if (!weekIds.length) return res.json(null);
    const [matches, bets, users] = await Promise.all([
      Match.find({ weekId: { $in: weekIds } }, 'weekId team1 team2 result odds').lean(),
      Bet.find({ weekId: { $in: weekIds } }, 'userId matchId weekId prediction points').lean(),
      User.find(await playersFilter(req, { base: { role: { $ne: 'admin' } }, includeBot: true }), 'name role').lean()
    ]);
    const roster = users.map((u) => ({ ...u, role: u.role || 'player' }));
    res.json(buildWrapped({ matches, bets, users: roster, userId: req.params.userId }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/stats/month-race?season=2026-27&month=12 - 🏁 הטבלה החודשית אחרי כל
// משחק, לסרטון המרוץ (services/monthRace.js). רק הליגה של הבקשה
router.get('/month-race', async (req, res) => {
  try {
    const season = String(req.query.season || '');
    const month = Number(req.query.month);
    if (!season || !(month >= 1 && month <= 12)) return res.status(400).json({ message: 'חסרים עונה וחודש' });
    const { leagueFilter, playersFilter } = require('../services/leagueScope');
    const scope = leagueFilter(req);
    const weeks = await Week.find({ season, month, active: true, ...scope }, 'active').lean();
    if (!weeks.length) return res.json(null);
    const inWeeks = { weekId: { $in: weeks.map((w) => w._id) } };
    const [matches, bets, scores, users, exclusions] = await Promise.all([
      Match.find(inWeeks, 'weekId team1 team2 result fullDate postponed').lean(),
      Bet.find(inWeeks, 'userId matchId weekId prediction points').lean(),
      Score.find(inWeeks, 'userId weekId').lean(),
      User.find(await playersFilter(req), 'name role avatar').lean(),
      MonthExclusion.find({ month, season, ...scope }, 'userId').lean()
    ]);
    const { buildMonthRace } = require('../services/monthRace');
    res.json(buildMonthRace({ weeks, matches, bets, scores, users, excludedIds: exclusions.map((e) => e.userId) }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/stats/hall-of-fame - 🏛️ אלופים ושיאים של הליגה (services/hallOfFame.js)
router.get('/hall-of-fame', async (req, res) => {
  try {
    const { loadHall } = require('../services/hallOfFame');
    const { leagueFilter } = require('../services/leagueScope');
    const weekFilter = leagueFilter(req);
    const data = await loadHall({ cacheKey: weekFilter.privateLeagueId || 'all', weekFilter });
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/stats/user/:userId - סטטיסטיקות של שחקן
router.get('/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;

    // ליגות פרטיות: רק שבועות הליגה של הבקשה, ורק שחקן שחבר בה
    const { leagueFilter, leagueWeekIds, playersFilter, memberIds } = require('../services/leagueScope');
    const scopedLeague = !req.league?.all;
    const lgWeekIds = scopedLeague ? await leagueWeekIds(req) : null;
    const lgMembers = scopedLeague ? (await memberIds(req.league?.id)).map(String) : null;
    if (scopedLeague && !lgMembers.includes(String(userId))) {
      // McCannkey אינו חבר רשמי, אבל מופיע בטבלה של ליגה שמפעילה אותו
      const target = await User.findById(userId, 'role').lean().catch(() => null);
      if (target?.role !== 'bot') return res.status(404).json({ message: 'השחקן לא נמצא' });
    }
    const inLeague = scopedLeague ? { weekId: { $in: lgWeekIds } } : {};

    // שליפת כל ההימורים של המשתמש עם פרטי משחק
    const bets = await Bet.find({ userId, ...inLeague }).populate('matchId', '-liveLog -notifiedEvents').populate('weekId');
    const scores = await Score.find({ userId, ...inLeague }).populate('weekId');

    // סינון הימורים עם משחקים שיש להם תוצאות
    const completedBets = bets.filter(bet => {
      const match = bet.matchId;
      return match && match.result && match.result.team1Goals != null && match.result.team2Goals != null;
    });

    // === סטטיסטיקות בסיסיות ===
    let exactCount = 0;
    let directionCount = 0;
    let wrongCount = 0;
    let totalPoints = 0;

    // === סטטיסטיקות לפי קבוצה ===
    const teamStats = {}; // { teamName: { bets, exact, direction, wrong, points } }

    // סמל הקבוצה כפי שהגיע מ-365 בייבוא. נאסף מהמשחקים עצמם כדי שהטבלאות
    // יראו את הסמל האמיתי ולא ינחשו אותו לפי השם בצד הלקוח
    const teamLogos = {};

    // === התפלגות תוצאות ניחוש ===
    const predictionDistribution = { home: 0, draw: 0, away: 0 };
    const resultDistribution = { home: 0, draw: 0, away: 0 };

    // === ניחושים פופולריים ===
    const scorePredictions = {};

    for (const bet of completedBets) {
      const match = bet.matchId;
      const pred = bet.prediction;
      if (!pred || pred.team1Goals == null || pred.team2Goals == null) continue;

      const actualHome = match.result.team1Goals;
      const actualAway = match.result.team2Goals;
      const predHome = pred.team1Goals;
      const predAway = pred.team2Goals;

      // סוג תוצאה
      const isExact = (predHome === actualHome && predAway === actualAway);
      const actualDirection = actualHome > actualAway ? 'home' : actualHome < actualAway ? 'away' : 'draw';
      const predDirection = predHome > predAway ? 'home' : predHome < predAway ? 'away' : 'draw';
      const isDirection = !isExact && (actualDirection === predDirection);

      if (isExact) exactCount++;
      else if (isDirection) directionCount++;
      else wrongCount++;

      totalPoints += bet.points || 0;

      // התפלגות
      predictionDistribution[predDirection]++;
      resultDistribution[actualDirection]++;

      // ניחוש פופולרי
      const scoreKey = predHome + '-' + predAway;
      scorePredictions[scoreKey] = (scorePredictions[scoreKey] || 0) + 1;

      // סטטיסטיקה לפי קבוצה
      const team1 = normalizeTeamName(match.team1);
      const team2 = normalizeTeamName(match.team2);

      if (match.team1LogoUrl && !teamLogos[team1]) teamLogos[team1] = match.team1LogoUrl;
      if (match.team2LogoUrl && !teamLogos[team2]) teamLogos[team2] = match.team2LogoUrl;

      for (const team of [team1, team2]) {
        if (!teamStats[team]) {
          teamStats[team] = { bets: 0, exact: 0, direction: 0, wrong: 0, points: 0 };
        }
        teamStats[team].bets++;
        if (isExact) teamStats[team].exact++;
        else if (isDirection) teamStats[team].direction++;
        else teamStats[team].wrong++;
        teamStats[team].points += bet.points || 0;
      }
    }

    // === סטטיסטיקות לפי שבוע (ציר זמן) ===
    const weeklyTimeline = buildWeeklyTimeline(scores);

    // === קבוצות מובילות (לפי אחוז דיוק) ===
    const teamStatsArray = Object.entries(teamStats)
      .map(([name, stats]) => ({
        name,
        logo: teamLogos[name] || null,
        ...stats,
        accuracy: stats.bets > 0 ? Math.round(((stats.exact + stats.direction) / stats.bets) * 100) : 0,
        exactRate: stats.bets > 0 ? Math.round((stats.exact / stats.bets) * 100) : 0,
        avgPoints: stats.bets > 0 ? Math.round((stats.points / stats.bets) * 10) / 10 : 0,
      }))
      .sort((a, b) => b.bets - a.bets);

    // קבוצות שהכי טוב/רע מנחשים (מינימום 3 הימורים)
    const teamsWithEnoughData = teamStatsArray.filter(t => t.bets >= 3);
    const bestTeams = [...teamsWithEnoughData].sort((a, b) => b.accuracy - a.accuracy || b.exactRate - a.exactRate).slice(0, 5);
    const worstTeams = [...teamsWithEnoughData].sort((a, b) => a.accuracy - b.accuracy || a.exactRate - b.exactRate).slice(0, 5);

    // ניחושים פופולריים - top 5
    const topPredictions = Object.entries(scorePredictions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([score, count]) => ({ score, count }));

    // === רצפים === (services/streaks.js: לפי מועד המשחק, כולל רצף בולים)
    const { bestHitStreak, currentHitStreak, bestExactStreak, currentExactStreak } = computeStreaks(
      completedBets.map((bet) => ({ match: bet.matchId, prediction: bet.prediction }))
    );

    // "כמה קרוב היית" - ניתוח ההחמצות. הניקודים של שאר השחקנים נדרשים
    // כדי לענות על השאלה המעניינת באמת: איזה מקום בטבלה השבועית היה
    // השער הזה נותן. נשלפים רק לשבועות שבהם המשתמש בכלל הימר.
    const weekIds = [...new Set(completedBets.map((b) => String(b.weekId?._id || b.weekId || '')))].filter(Boolean);

    // מנהלים מוחרגים בדיוק כמו בטבלה עצמה. בלי זה המקום שמוצג כאן היה
    // נופל בדרגה אחת מהמקום שהשחקן רואה בטבלה, וזה בדיוק סוג הפער
    // שגורם לאנשים לא להאמין למספר.
    const adminIds = (await User.find({ role: { $in: ['admin', 'bot'] } }, '_id').lean()).map((u) => u._id);

    const rivalScores = weekIds.length
      ? await Score.find(
          { weekId: { $in: weekIds }, userId: { $nin: [userId, ...adminIds], ...(scopedLeague ? { $in: lgMembers } : {}) } },
          'weekId weeklyScore'
        ).lean()
      : [];

    const weeklyRivals = new Map();
    for (const row of rivalScores) {
      const key = String(row.weekId);
      if (!weeklyRivals.has(key)) weeklyRivals.set(key, []);
      weeklyRivals.get(key).push(row.weeklyScore || 0);
    }

    const nearMisses = buildNearMissReport(
      completedBets.map((b) => ({
        prediction: b.prediction,
        match: b.matchId,
        weekId: String(b.weekId?._id || b.weekId || ''),
        weekName: b.weekId?.name || ''
      })),
      weeklyRivals
    );

    // === התאום בהימורים ===
    // רק שבועות נעולים - אותו כלל של "כל ההימורים". בשבוע פתוח ההשוואה
    // הייתה מסגירה מה אחרים הימרו לפני שההימורים נסגרו
    const now = new Date();
    const isClosed = (w) => w && (w.locked || (w.lockTime && now >= new Date(w.lockTime)));
    const closedBets = bets.filter((b) => b.matchId && isClosed(b.weekId));
    const closedMatchIds = closedBets.map((b) => b.matchId._id);
    const [otherBets, comparablePlayers] = closedMatchIds.length === 0
      ? [[], []]
      : await Promise.all([
          Bet.find({ matchId: { $in: closedMatchIds }, userId: { $ne: userId } }, 'userId matchId prediction').lean(),
          User.find({ ...(await playersFilter(req, { base: { role: { $ne: 'admin' } } })), ...(scopedLeague ? { _id: { $in: lgMembers.filter((x) => x !== String(userId)) } } : { _id: { $ne: userId } }) }, 'name').lean(),
        ]);
    const bettingTwins = buildBettingTwins(
      closedBets.map((b) => ({ matchId: b.matchId._id, prediction: b.prediction })),
      otherBets,
      comparablePlayers
    );

    // === תובנות נוספות ===
    // פריט אחיד לכל הימור שהסתיים, שממנו כל התובנות מחושבות
    const insightItems = completedBets.map((b) => ({
      matchId: String(b.matchId._id),
      prediction: b.prediction,
      result: b.matchId.result,
      points: b.points || 0,
      leagueId: b.matchId.leagueId ? String(b.matchId.leagueId._id || b.matchId.leagueId) : null,
      team1: b.matchId.team1,
      team2: b.matchId.team2,
      label: `${b.matchId.team1} - ${b.matchId.team2}`,
    }));

    const leagueIds = [...new Set(insightItems.map((x) => x.leagueId).filter(Boolean))];
    const leagueRows = leagueIds.length ? await League.find({ _id: { $in: leagueIds } }, 'name color').lean() : [];
    const leagueMap = new Map(leagueRows.map((l) => [String(l._id), { name: l.name, color: l.color }]));

    // הקבוצה של ערכת הנושא. שמות הערכות חיים רק בצד הלקוח, ולכן השם
    // מגיע בבקשה. בלי שם (ערכת ברירת מחדל) - אין כרטיס
    const themeTeam = typeof req.query.team === 'string' ? req.query.team.trim().slice(0, 60) : '';

    // נגד הקהל: רק משחקים בשבועות נעולים (otherBets כבר מסונן כך), ורק
    // שחקנים אמיתיים - בלי אדמינים, בדיוק כמו בתאום
    const comparableIds = new Set(comparablePlayers.map((p) => String(p._id)));
    const othersByMatch = new Map();
    for (const b of otherBets) {
      if (!comparableIds.has(String(b.userId))) continue;
      const key = String(b.matchId);
      if (!othersByMatch.has(key)) othersByMatch.set(key, []);
      othersByMatch.get(key).push(b.prediction);
    }
    const closedSet = new Set(closedMatchIds.map(String));

    // המקום בטבלה העונתית לאורך העונה הנוכחית (העונה של השבוע האחרון
    // שבו השחקן קיבל ניקוד)
    const weekTime = (w) => new Date(w.lockTime || w.createdAt || 0).getTime();
    let seasonRank = [];
    const latestScored = scores
      .filter((s) => s.weekId)
      .sort((a, b) => weekTime(b.weekId) - weekTime(a.weekId))[0];
    if (latestScored) {
      const season = latestScored.weekId.season;
      // אותם כללים כמו הטבלה העונתית: רק שבועות פעילים, ושחקן שהוחרג
      // מחודש מסוים לא נספר בשבועות של אותו חודש
      const seasonWeeks = (await Week.find({ season, active: true, ...leagueFilter(req) }, 'name month lockTime createdAt').lean())
        .sort((a, b) => weekTime(a) - weekTime(b));
      const [seasonScores, exclusions] = await Promise.all([
        Score.find(
          { weekId: { $in: seasonWeeks.map((w) => w._id) }, userId: { $nin: adminIds, ...(scopedLeague ? { $in: lgMembers } : {}) } },
          'userId weekId weeklyScore'
        ).lean(),
        MonthExclusion.find({ season, ...leagueFilter(req) }, 'userId month').lean(),
      ]);
      const excluded = new Set(exclusions.map((e) => `${e.userId}:${e.month}`));
      const monthOf = new Map(seasonWeeks.map((w) => [String(w._id), w.month || new Date(w.createdAt).getMonth() + 1]));
      const counted = seasonScores.filter((sc) => !excluded.has(`${sc.userId}:${monthOf.get(String(sc.weekId))}`));
      seasonRank = rankHistory(seasonWeeks, counted, userId);
    }

    const insights = {
      goals: goalsTendency(insightItems),
      leagues: byLeague(insightItems, leagueMap),
      themeTeam: themeTeam ? teamBias(insightItems, themeTeam, sameTeam) : null,
      crowd: vsCrowd(insightItems.filter((x) => closedSet.has(x.matchId)), othersByMatch),
      seasonRank,
    };

    res.json({
      insights,
      overview: {
        totalBets: completedBets.length,
        exactCount,
        directionCount,
        wrongCount,
        totalPoints: Math.round(totalPoints * 10) / 10,
        accuracy: completedBets.length > 0 ? Math.round(((exactCount + directionCount) / completedBets.length) * 100) : 0,
        exactRate: completedBets.length > 0 ? Math.round((exactCount / completedBets.length) * 100) : 0,
      },
      weeklyTimeline,
      predictionDistribution,
      resultDistribution,
      topPredictions,
      bestTeams,
      worstTeams,
      teamStats: teamStatsArray.slice(0, 20),
      bestHitStreak,
      currentHitStreak,
      bestExactStreak,
      currentExactStreak,
      nearMisses,
      bettingTwins,
    });

  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stats/luck-table - מי הפסיד הכי הרבה נקודות לשער בודד
//
// טבלה אחת לכל הליגה, ולכן היא מחושבת פעם אחת ומוגשת מהזיכרון לכולם.
// בלי הקאש כל שחקן שנכנס ללשונית היה גורר שליפה של כל ההימורים במסד.
const luckCache = new Map();
const LUCK_TTL_MS = 5 * 60 * 1000;

router.get('/luck-table', async (req, res) => {
  try {
    // טבלה לכל ליגה פרטית - ומטמון לכל ליגה
    const ck = req.league?.all ? 'all' : String(req.league?.id || 'none');
    const hit = luckCache.get(ck);
    if (hit && Date.now() - hit.at < LUCK_TTL_MS) {
      return res.json(hit.rows);
    }

    const { leagueWeekIds, playersFilter } = require('../services/leagueScope');
    const inLeague = req.league?.all ? {} : { weekId: { $in: await leagueWeekIds(req) } };
    const [players, bets, matches] = await Promise.all([
      User.find(await playersFilter(req), 'name').lean(),
      Bet.find(inLeague, 'userId matchId prediction').lean(),
      Match.find(inLeague, 'result odds').lean()
    ]);

    const matchById = new Map(matches.map((m) => [String(m._id), m]));
    const rows = buildLuckTable(
      bets.map((b) => ({
        userId: b.userId,
        prediction: b.prediction,
        match: matchById.get(String(b.matchId))
      })),
      players
    );

    luckCache.set(ck, { at: Date.now(), rows });
    res.json(rows);
  } catch (error) {
    console.error('luck-table error:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stats/courage-table - מי הולך נגד היחסים, והאם זה משתלם לו
//
// כמו טבלת חוסר המזל: טבלה אחת לכל הליגה, ולכן מחושבת פעם אחת ומוגשת
// מהזיכרון לכולם במקום שליפה מלאה לכל כניסה
const courageCache = new Map();

router.get('/courage-table', async (req, res) => {
  try {
    const ck = req.league?.all ? 'all' : String(req.league?.id || 'none');
    const hit = courageCache.get(ck);
    if (hit && Date.now() - hit.at < LUCK_TTL_MS) {
      return res.json(hit.rows);
    }

    const { leagueWeekIds, playersFilter } = require('../services/leagueScope');
    const inLeague = req.league?.all ? {} : { weekId: { $in: await leagueWeekIds(req) } };
    const [players, bets, matches] = await Promise.all([
      User.find(await playersFilter(req), 'name').lean(),
      Bet.find(inLeague, 'userId matchId prediction points').lean(),
      Match.find(inLeague, 'result odds').lean()
    ]);

    const matchById = new Map(matches.map((m) => [String(m._id), m]));
    const rows = buildCourageTable(
      bets.map((b) => ({
        userId: b.userId,
        prediction: b.prediction,
        points: b.points,
        match: matchById.get(String(b.matchId))
      })),
      players
    );

    courageCache.set(ck, { at: Date.now(), rows });
    res.json(rows);
  } catch (error) {
    console.error('courage-table error:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stats/admin - סטטיסטיקות מקיפות לאדמין
router.get('/admin', requireAdmin, async (req, res) => {
  try {
    const User = require('../models/User');
    const League = require('../models/League');

    const MonthExclusion = require('../models/MonthExclusion');

    // הליגה שנבחרה בפאנל ("עובדים על"), או כל המערכת
    const { leagueFilter, memberIds } = require('../services/leagueScope');
    const lf = leagueFilter(req);
    const scoped = !req.league?.all;
    const lgWeekIds = scoped ? await Week.find(lf).distinct('_id') : null;
    const inWeeks = scoped ? { weekId: { $in: lgWeekIds } } : {};
    const usersQ = scoped ? { $or: [{ _id: { $in: await memberIds(req.league.id) } }, { role: 'admin' }] } : {};
    const [allUsers, allWeeks, allMatches, allBets, allScores, allExclusions] = await Promise.all([
      User.find(usersQ).lean(),
      Week.find(lf).sort({ createdAt: 1 }).lean(),
      Match.find(inWeeks).lean(),
      Bet.find(inWeeks).populate('matchId', '-liveLog -notifiedEvents').populate('weekId').lean(),
      Score.find(inWeeks).populate('weekId').populate('userId').lean(),
      MonthExclusion.find(lf, 'userId month season').lean(),
    ]);

    const players = allUsers.filter(u => u.role !== 'admin');
    const matchesWithResults = allMatches.filter(m => m.result && m.result.team1Goals != null);

    // === סטטיסטיקות כלליות ===
    const systemOverview = {
      totalPlayers: players.length,
      totalWeeks: allWeeks.length,
      activeWeeks: allWeeks.filter(w => w.active).length,
      totalMatches: allMatches.length,
      matchesWithResults: matchesWithResults.length,
      totalBets: allBets.length,
      avgBetsPerMatch: allMatches.length > 0 ? Math.round(allBets.length / allMatches.length * 10) / 10 : 0,
      avgBetsPerPlayer: players.length > 0 ? Math.round(allBets.length / players.length * 10) / 10 : 0,
    };

    // === Helper: classify bet ===
    function classifyBet(bet) {
      const match = bet.matchId;
      const pred = bet.prediction;
      if (!match || !pred || !match.result || match.result.team1Goals == null) return null;

      const isExact = pred.team1Goals === match.result.team1Goals && pred.team2Goals === match.result.team2Goals;
      const actualDir = match.result.team1Goals > match.result.team2Goals ? 'home' : match.result.team1Goals < match.result.team2Goals ? 'away' : 'draw';
      const predDir = pred.team1Goals > pred.team2Goals ? 'home' : pred.team1Goals < pred.team2Goals ? 'away' : 'draw';
      const isDirection = !isExact && actualDir === predDir;

      return { isExact, isDirection, isWrong: !isExact && !isDirection, points: bet.points || 0 };
    }

    // === סטטיסטיקות לפי שחקן (דירוג מקיף) ===
    const playerStatsMap = {};
    for (const player of players) {
      playerStatsMap[player._id.toString()] = {
        id: player._id,
        name: player.name,
        username: player.username,
        totalBets: 0,
        completedBets: 0,
        exact: 0,
        direction: 0,
        wrong: 0,
        points: 0,
        weeklyScores: [],
      };
    }

    // Process bets
    const completedBets = [];
    for (const bet of allBets) {
      const uid = (bet.userId || '').toString();
      if (!playerStatsMap[uid]) continue;
      playerStatsMap[uid].totalBets++;

      const result = classifyBet(bet);
      if (!result) continue;

      playerStatsMap[uid].completedBets++;
      if (result.isExact) playerStatsMap[uid].exact++;
      else if (result.isDirection) playerStatsMap[uid].direction++;
      else playerStatsMap[uid].wrong++;
      playerStatsMap[uid].points += result.points;

      completedBets.push(bet);
    }

    // Process scores for weekly data
    for (const score of allScores) {
      if (!score.userId || !score.weekId) continue;
      const uid = (score.userId._id || score.userId).toString();
      if (playerStatsMap[uid]) {
        playerStatsMap[uid].weeklyScores.push({
          weekName: score.weekId.name || '',
          weeklyScore: score.weeklyScore || 0,
        });
      }
    }

    // השתתפות אמיתית: מתוך השבועות שבהם השחקן היה יכול להמר, בכמה הימר.
    // הנוסחה הקודמת חילקה את מספר רשומות הניקוד שלו במספר השבועות אי פעם,
    // ורשומת ניקוד נוצרת לכל משתמש בכל חישוב - גם למי שלא הימר כלום. לכן
    // כמעט כולם הוצגו כ-98% בעוד ההשתתפות בפועל נעה בין 15% ל-98%.
    const weeksWithMatches = new Set(allMatches.map((m) => String(m.weekId)));
    const participationRows = buildParticipation(
      players,
      allWeeks.map((w) => ({ ...w, hasMatches: weeksWithMatches.has(String(w._id)) })),
      allBets.map((b) => ({ userId: b.userId, weekId: b.weekId?._id || b.weekId })),
      allExclusions
    );
    const participationByUser = new Map(
      participationRows.map((r) => [r.userId, {
        participation: r.participation,
        weeksPlayed: r.weeksPlayed,
        weeksAvailable: r.weeksAvailable,
        weeksMissed: r.weeksMissed
      }])
    );

    // Build player rankings
    const playerRankings = Object.values(playerStatsMap)
      .map(p => ({
        ...p,
        accuracy: p.completedBets > 0 ? Math.round(((p.exact + p.direction) / p.completedBets) * 100) : 0,
        exactRate: p.completedBets > 0 ? Math.round((p.exact / p.completedBets) * 100) : 0,
        avgPoints: p.completedBets > 0 ? Math.round((p.points / p.completedBets) * 10) / 10 : 0,
        points: Math.round(p.points * 10) / 10,
        ...(participationByUser.get(String(p.id)) || { participation: 0, weeksPlayed: 0, weeksAvailable: 0, weeksMissed: 0 }),
      }))
      .sort((a, b) => b.points - a.points);

    // === דירוגים שונים ===
    const topByPoints = [...playerRankings].slice(0, 10);
    const topByAccuracy = [...playerRankings].filter(p => p.completedBets >= 10).sort((a, b) => b.accuracy - a.accuracy).slice(0, 10);
    const topByExact = [...playerRankings].filter(p => p.completedBets >= 10).sort((a, b) => b.exactRate - a.exactRate).slice(0, 10);
    const topByParticipation = [...playerRankings].sort((a, b) => b.participation - a.participation).slice(0, 10);

    // === סטטיסטיקות לפי שבוע ===
    const weeklyStats = [];
    for (const week of allWeeks) {
      const weekBets = allBets.filter(b => {
        const wid = b.weekId && (b.weekId._id || b.weekId);
        return wid && wid.toString() === week._id.toString();
      });

      const weekScores = allScores.filter(s => {
        const wid = s.weekId && (s.weekId._id || s.weekId);
        return wid && wid.toString() === week._id.toString();
      });

      let weekExact = 0, weekDir = 0, weekWrong = 0;
      for (const bet of weekBets) {
        const r = classifyBet(bet);
        if (!r) continue;
        if (r.isExact) weekExact++;
        else if (r.isDirection) weekDir++;
        else weekWrong++;
      }

      const totalClassified = weekExact + weekDir + weekWrong;
      const activePlayers = new Set(weekBets.map(b => (b.userId || '').toString())).size;

      // Best player this week
      let bestPlayer = null;
      let bestScore = -1;
      for (const s of weekScores) {
        if (s.userId && s.userId.role !== 'admin' && s.userId.role !== 'bot' && (s.weeklyScore || 0) > bestScore) {
          bestScore = s.weeklyScore;
          bestPlayer = s.userId.name;
        }
      }

      weeklyStats.push({
        weekName: week.name,
        activePlayers,
        totalBets: weekBets.length,
        exact: weekExact,
        direction: weekDir,
        wrong: weekWrong,
        accuracy: totalClassified > 0 ? Math.round(((weekExact + weekDir) / totalClassified) * 100) : 0,
        bestPlayer,
        bestScore,
      });
    }

    // === סטטיסטיקות לפי קבוצה (כלל השחקנים) ===
    const globalTeamStats = {};
    const globalTeamLogos = {};
    for (const bet of completedBets) {
      const match = bet.matchId;
      if (!match) continue;
      const r = classifyBet(bet);
      if (!r) continue;

      const team1 = normalizeTeamName(match.team1);
      const team2 = normalizeTeamName(match.team2);

      if (match.team1LogoUrl && !globalTeamLogos[team1]) globalTeamLogos[team1] = match.team1LogoUrl;
      if (match.team2LogoUrl && !globalTeamLogos[team2]) globalTeamLogos[team2] = match.team2LogoUrl;

      for (const team of [team1, team2]) {
        if (!globalTeamStats[team]) {
          globalTeamStats[team] = { bets: 0, exact: 0, direction: 0, wrong: 0 };
        }
        globalTeamStats[team].bets++;
        if (r.isExact) globalTeamStats[team].exact++;
        else if (r.isDirection) globalTeamStats[team].direction++;
        else globalTeamStats[team].wrong++;
      }
    }

    const globalTeamRankings = Object.entries(globalTeamStats)
      .map(([name, s]) => ({
        name,
        logo: globalTeamLogos[name] || null,
        ...s,
        accuracy: s.bets > 0 ? Math.round(((s.exact + s.direction) / s.bets) * 100) : 0,
        exactRate: s.bets > 0 ? Math.round((s.exact / s.bets) * 100) : 0,
      }))
      .sort((a, b) => b.bets - a.bets);

    const teamsEnough = globalTeamRankings.filter(t => t.bets >= 20);
    const easiestTeams = [...teamsEnough].sort((a, b) => b.accuracy - a.accuracy).slice(0, 5);
    const hardestTeams = [...teamsEnough].sort((a, b) => a.accuracy - b.accuracy).slice(0, 5);

    // === תוצאות מפתיעות - משחקים שאף אחד לא ניחש נכון ===
    const matchBetMap = {};
    for (const bet of completedBets) {
      const mid = bet.matchId && bet.matchId._id && bet.matchId._id.toString();
      if (!mid) continue;
      if (!matchBetMap[mid]) matchBetMap[mid] = { match: bet.matchId, bets: [], exactCount: 0 };
      const r = classifyBet(bet);
      if (r) {
        matchBetMap[mid].bets.push(bet);
        if (r.isExact) matchBetMap[mid].exactCount++;
      }
    }

    const surprisingMatches = Object.values(matchBetMap)
      .filter(m => m.bets.length >= 5 && m.exactCount === 0)
      .sort((a, b) => b.bets.length - a.bets.length)
      .slice(0, 5)
      .map(m => ({
        team1: m.match.team1,
        team2: m.match.team2,
        result: m.match.result.team1Goals + '-' + m.match.result.team2Goals,
        totalBets: m.bets.length,
      }));

    // === ניחוש פופולרי כללי ===
    const globalPredictions = {};
    for (const bet of completedBets) {
      const pred = bet.prediction;
      if (!pred || pred.team1Goals == null) continue;
      const key = pred.team1Goals + '-' + pred.team2Goals;
      globalPredictions[key] = (globalPredictions[key] || 0) + 1;
    }
    const topGlobalPredictions = Object.entries(globalPredictions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([score, count]) => ({ score, count }));

    // === תוצאות בפועל הכי נפוצות ===
    const resultCounts = {};
    for (const match of matchesWithResults) {
      const key = match.result.team1Goals + '-' + match.result.team2Goals;
      resultCounts[key] = (resultCounts[key] || 0) + 1;
    }
    const topResults = Object.entries(resultCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([score, count]) => ({ score, count }));

    res.json({
      systemOverview,
      playerRankings,
      topByPoints,
      topByAccuracy,
      topByExact,
      topByParticipation,
      weeklyStats,
      globalTeamRankings: globalTeamRankings.slice(0, 25),
      easiestTeams,
      hardestTeams,
      surprisingMatches,
      topGlobalPredictions,
      topResults,
    });

  } catch (error) {
    console.error('Admin stats error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
