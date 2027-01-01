const express = require('express');
const Score = require('../models/Score');
const Bet = require('../models/Bet');
const Match = require('../models/Match');
const User = require('../models/User');
const Week = require('../models/Week');
const MonthExclusion = require('../models/MonthExclusion');
const { sendNotificationToUsers } = require('../services/pushNotifications');
const { logAdminAction } = require('../services/auditService');
const { requireAdmin, requireUser } = require('../middleware/requireAdmin');
const { calculateBetPoints, loneWolfKeys } = require('../services/scoring');
const { rulesOfWeek, boostKeys, keyOf, markBoosts } = require('../services/leagueRules');
const { describeEvent, eventKey, selectMatchEndRecipients } = require('../services/matchEvents');
const { requireLeagueManager, fromWeekParam, fromMatchParam, fromBodyWeek, fromCurrentLeague } = require('../middleware/leagueManager');
const router = express.Router();

// סכום של נקודות שבריות (1.6 + 0.8 + ...) מייצר בנקודה צפה ערכים כמו
// 3.4000000000000004, וזה בדיוק מה שהופיע בטבלה. מעגלים בכל מקום שסוכם
const round1 = (n) => Math.round((n || 0) * 10) / 10;

// Calculate scores for a week
router.post('/calculate/:weekId', requireLeagueManager(fromWeekParam('weekId')), async (req, res) => {
  try {
    const weekId = req.params.weekId;
    const { matchId, matchIds, adminId } = req.body || {};

    // המשחקים שהתוצאה שלהם נכנסה בבקשה הזו - רק עליהם נשלחת התראת "בול".
    // בלי זה, כל חישוב ניקוד מחדש היה מפוצץ את כולם בהתראות על משחקים ישנים.
    const notifyMatchIds = new Set(
      [...(Array.isArray(matchIds) ? matchIds : []), ...(matchId ? [matchId] : [])].map(String)
    );

    const week = await Week.findById(weekId);

    // הכל נשלף בשלוש שאילתות ומחושב בזיכרון. הגרסה הקודמת שלפה הימור אחד
    // בכל פעם בתוך לולאה כפולה (משתמשים x משחקים) והגיעה ל-~240 סיבובים
    // למסד, כ-30 שניות לשבוע אחד - מספיק קרוב ל-timeout כדי להיכשל.
    const allWeekMatches = await Match.find({ weekId });

    const hasResult = (m) => m.result && m.result.team1Goals != null && m.result.team2Goals != null;
    const playedMatches = allWeekMatches.filter(hasResult);
    const matchById = new Map(allWeekMatches.map((m) => [m._id.toString(), m]));

    const bets = await Bet.find({ matchId: { $in: allWeekMatches.map((m) => m._id) } });
    // כללי ליגה מיוחדים שבתוקף בשבוע הזה (בוסט, בול במשחק שערים)
    const rules = week ? await rulesOfWeek(week) : null;
    const boosts = rules?.boost ? await boostKeys(weekId) : new Set();

    // מי מקבל ניקוד בשבוע הזה: חברי הליגה הפרטית של השבוע, McCannkey אם
    // הליגה מפעילה אותו, וכל מי שהימר בו (גם מי שהוצא מאז מהליגה - ההיסטוריה
    // שלו נשמרת). בלי זה כל שחקן בכל ליגה היה מקבל 0 בכל שבוע של ליגה אחרת
    const leagueId = week?.privateLeagueId || null;
    const { memberIds } = require('../services/leagueScope');
    const PrivateLeague = require('../models/PrivateLeague');
    const lg = leagueId ? await PrivateLeague.findById(leagueId, 'mccannkey').lean() : null;
    const eligible = new Set([
      ...(leagueId ? (await memberIds(leagueId)).map(String) : []),
      ...bets.map((b) => String(b.userId))
    ]);
    const users = await User.find(leagueId
      ? { $or: [{ _id: { $in: [...eligible] } }, ...(lg?.mccannkey ? [{ role: 'bot' }] : [])] }
      : {});
    // השבועות של אותה ליגה - לסכום המצטבר
    const leagueWeekIdList = leagueId ? await Week.find({ privateLeagueId: leagueId }).distinct('_id') : null;

    const betOps = [];
    const weeklyByUser = new Map();
    const exactByUser = new Map();
    const userById = new Map(users.map((u) => [u._id.toString(), u]));
    // 🐺 נגד הזרם - מי היה היחיד על קבוצה (בלי מנהלים ובוט)
    const wolves = rules?.contrarian
      ? loneWolfKeys(bets, (uid) => { const u = userById.get(uid); return !!u && u.role !== 'admin' && u.role !== 'bot'; })
      : new Set();

    // מועמדים להתראת סוף משחק, ומי שקלע בול באותו משחק.
    // הזיווג הוא לפי משתמש *ומשחק* ולא לפי משתמש בלבד: מי שקלע בול במשחק
    // אחד עדיין אמור לקבל התראת סוף משחק על משחק אחר באותה ריצה
    const endCandidates = [];
    const exactPairs = new Set();

    for (const bet of bets) {
      const match = matchById.get(bet.matchId.toString());
      if (!match) continue;

      // משחק בלי תוצאה מאפס את הנקודות, כמו קודם
      const points = hasResult(match)
        ? calculateBetPoints(bet.prediction, match.result, match.odds, { rules, boost: boosts.has(keyOf(bet)), loneWolf: wolves.has(keyOf(bet)), extraTime: bet.extraTime })
        : 0;

      if (bet.points !== points) {
        betOps.push({ updateOne: { filter: { _id: bet._id }, update: { $set: { points } } } });
      }

      const userId = bet.userId.toString();
      weeklyByUser.set(userId, (weeklyByUser.get(userId) || 0) + points);

      const isExact =
        hasResult(match) &&
        notifyMatchIds.has(match._id.toString()) &&
        bet.prediction.team1Goals === match.result.team1Goals &&
        bet.prediction.team2Goals === match.result.team2Goals;

      // כל הימור על משחק שתוצאתו נכנסה עכשיו הוא מועמד להתראת סוף משחק,
      // עם הניקוד שהרגע חושב עבורו
      if (hasResult(match) && notifyMatchIds.has(match._id.toString())) {
        const user = userById.get(userId);
        if (user && user.role !== 'admin') {
          endCandidates.push({ userId, matchId: String(match._id), match, points });
          if (isExact) exactPairs.add(`${userId}:${match._id}`);
        }
      }

      if (isExact) {
        const user = userById.get(userId);
        if (user && user.role !== 'admin') {
          if (!exactByUser.has(userId)) {
            exactByUser.set(userId, { userId: user._id, name: user.name, exactCount: 0, exactMatches: [] });
          }
          const entry = exactByUser.get(userId);
          entry.exactCount++;
          entry.exactMatches.push({
            matchId: String(match._id),
            team1: match.team1,
            team2: match.team2,
            // רווחים סביב המקף בכוונה: בשורה עברית זו הצורה היחידה
            // שבה שערי team1 נשארים בצד שבו נמצא שמה
            score: `${match.result.team1Goals} - ${match.result.team2Goals}`
          });
        }
      }
    }

    if (betOps.length > 0) await Bet.bulkWrite(betOps);

    // ניקוד שבועי. כשאין בכלל תוצאות לא יוצרים רשומות חדשות - רק מאפסים קיימות
    const now = new Date();
    const scoreOps = users.map((u) => ({
      updateOne: {
        filter: { userId: u._id, weekId },
        update: { $set: { weeklyScore: round1(weeklyByUser.get(u._id.toString())), updatedAt: now } },
        upsert: playedMatches.length > 0
      }
    }));
    if (scoreOps.length > 0) await Score.bulkWrite(scoreOps);

    // סכום מצטבר לכל משתמש - אגרגציה אחת במקום שאילתה לכל משתמש
    // הסכום המצטבר - בתוך הליגה בלבד: מי שמשחק בשתי ליגות מקבל סכום נפרד לכל אחת
    const inLeague = leagueWeekIdList ? { weekId: { $in: leagueWeekIdList } } : {};
    const totals = await Score.aggregate([
      ...(leagueWeekIdList ? [{ $match: inLeague }] : []),
      { $group: { _id: '$userId', total: { $sum: '$weeklyScore' } } }
    ]);
    if (totals.length > 0) {
      await Score.bulkWrite(
        totals.map((t) => ({
          updateMany: { filter: { userId: t._id, ...inLeague }, update: { $set: { totalScore: round1(t.total) } } }
        }))
      );
    }

    if (playedMatches.length === 0) {
      await Week.findByIdAndUpdate(weekId, { scoresCalculatedAt: now });
      return res.json({ message: 'Scores reset successfully (no results found)' });
    }

    // מוחרגים מהחודש אינם בתחרות, ולכן אינם מקבלים אף התראת תוצאה
    const excludedIds = week
      ? (await MonthExclusion.find({ month: week.month, season: week.season, ...(leagueId ? { privateLeagueId: leagueId } : {}) })).map((e) => e.userId.toString())
      : [];

    // מי שהתראת הבול באמת יצאה אליו. רק עבורו ההתראה הזו "מכסה" את המשחק,
    // ולכן מי שכיבה התראות בול אך הפעיל התראות סוף משחק עדיין יקבל אחת -
    // אחרת הוא לא היה מקבל דבר דווקא על המשחק שקלע בו
    const exactNotifiedUserIds = new Set();

    // התראות "בול" למי שניחש במדויק את המשחקים שנכנסו עכשיו
    const exactScoreUsers = [...exactByUser.values()];
    if (exactScoreUsers.length > 0) {
      try {
        const usersToNotify = exactScoreUsers.filter((eu) => {
          if (excludedIds.includes(eu.userId.toString())) return false;
          const u = userById.get(eu.userId.toString());
          return u && u.pushSettings?.enabled && u.pushSettings?.exactScoreAlerts !== false;
        });

        for (const eu of usersToNotify) {
          const title = '🎯 דייקת!';
          const matchLines = eu.exactMatches.map((m) => `⚽ ${m.team1} ${m.score} ${m.team2}`).join('\n');
          const body = `ניחשת בול!\n${matchLines}\nכל הכבוד 🔥`;
          // לחיצה על ההתראה מובילה למשחק עצמו בכל ההימורים, ולא ללשונית
          // ההימורים: מי שקלע בול רוצה לראות מה כולם ניחשו, לא להמר שוב.
          // כשיש כמה משחקים אין משחק אחד לפתוח, ולכן רק השבוע
          const single = eu.exactMatches.length === 1 ? eu.exactMatches[0] : null;
          const url = single
            ? `/#/betting?week=${weekId}&match=${single.matchId}`
            : `/#/betting?week=${weekId}`;

          await require('../services/leagueNotify').sendToLeagueUsers(leagueId, [eu.userId], title, body, {
            type: 'exact_score',
            url,
            // חישוב ניקוד שרץ שוב על אותן תוצאות לא יוסיף התראה שנייה
            // על המכשיר, אלא יחליף את הקיימת
            dedupeKey: `exact:${leagueId || ''}:${eu.exactMatches.map((m) => `${m.team1}${m.score}${m.team2}`).join('|')}`
          });
          exactNotifiedUserIds.add(eu.userId.toString());
        }
        if (usersToNotify.length > 0) {
          console.log(`🎯 Exact score notifications sent to ${usersToNotify.length} users`);
        }
      } catch (pushError) {
        console.error('Push notification error (non-critical):', pushError.message);
      }
    }

    // 🔚 התראת סוף משחק, עם הניקוד שכל אחד הרוויח.
    //
    // יושבת כאן ולא בסריקה החיה מפני שרק אחרי החישוב יש ניקוד לדווח עליו,
    // והמספר שיוצא בהתראה הוא בדיוק זה שנכנס לטבלה.
    //
    // מי שקלע בול באותו משחק מקבל את התראת הבול בלבד: שתי התראות על אותו
    // משחק הן רעש, והבול הוא הבשורה הטובה מביניהן
    if (endCandidates.length > 0) {
      try {
        const recipients = selectMatchEndRecipients({
          candidates: endCandidates,
          exactPairs,
          exactNotifiedUserIds,
          excludedIds,
          wantsEndAlert: (uid) => {
            const u = userById.get(uid);
            return !!(u && u.pushSettings?.enabled && u.pushSettings?.matchEndAlerts === true);
          }
        });

        for (const { userId, match, points } of recipients) {
          const event = {
            type: 'end',
            team1Goals: match.result.team1Goals,
            team2Goals: match.result.team2Goals,
            points
          };
          const text = describeEvent(event, match.team1, match.team2);
          await require('../services/leagueNotify').sendToLeagueUsers(leagueId, [userId], text.title, text.body, {
            type: 'match_end',
            matchId: String(match._id),
            points, // לאייקון: גולי שמח או עצוב (services/notificationStyle)
            // אותו היגיון: סוף משחק עם הניקוד מוביל למשחק עצמו
            url: `/#/betting?week=${weekId}&match=${String(match._id)}`,
            dedupeKey: `${leagueId || ''}:${match.externalId || match._id}:${eventKey(event)}`
          });
        }
        if (recipients.length > 0) {
          console.log(`🔚 Match end notifications sent to ${recipients.length} bettors`);
        }
      } catch (pushError) {
        console.error('Match end notification error (non-critical):', pushError.message);
      }
    }

    // Audit log
    if (adminId) {
      const weekName = week ? week.name : weekId;
      logAdminAction(adminId, 'חישוב ניקוד', `שבוע: ${weekName} (${playedMatches.length} משחקים)`, { weekId, matchId });
    }

    // מסמנים שהניקוד חושב על התוצאות הנוכחיות, כדי שה-cron יזהה שבוע
    // שנכנסו לו תוצאות אך הניקוד לא רץ עליהן
    await Week.findByIdAndUpdate(weekId, { scoresCalculatedAt: now });

    res.json({ message: 'Scores calculated successfully' });
  } catch (error) {
    console.error('❌ [scores/calculate] error:', error);
    res.status(500).json({ message: error.message });
  }
});

// Get leaderboard - תיקון: ללא אדמינים
// 🧮 בדיקת ניקוד לחודש: כל הימור מחושב מחדש ומושווה למה שנשמר. קריאה בלבד
router.get('/audit', requireAdmin, async (req, res) => {
  try {
    const { buildScoreAudit } = require('../services/scoreAudit');
    const month = parseInt(req.query.month, 10);
    const season = String(req.query.season || '');
    if (!month || month < 1 || month > 12 || !season) {
      return res.status(400).json({ message: 'צריך חודש ועונה' });
    }

    // הליגה שנבחרה בפאנל: בלי זה החודש של כל הליגות התערבב לדוח אחד
    const { leagueFilter } = require('../services/leagueScope');
    const lf = leagueFilter(req);
    const weeks = await Week.find({ month, season, ...lf }).lean();
    const weekIds = weeks.map((w) => w._id);
    const matches = await Match.find({ weekId: { $in: weekIds } }).lean();
    const [bets, scores, users, exclusions] = await Promise.all([
      Bet.find({ matchId: { $in: matches.map((m) => m._id) } }).lean(),
      Score.find({ weekId: { $in: weekIds } }).lean(),
      User.find({}, 'name role').lean(),
      MonthExclusion.find({ month, season, ...lf }, 'userId').lean()
    ]);

    const rulesByWeek = new Map(await Promise.all(weeks.map(async (w) => [String(w._id), await rulesOfWeek(w)])));
    const report = buildScoreAudit({ weeks, matches, bets: markBoosts(bets, await boostKeys(weekIds)), scores, users, exclusions, rulesByWeek });
    console.log(
      `🧮 [audit] ${month}/${season}: ${report.summary.betsChecked} הימורים, ` +
      `${report.summary.errors} שגיאות, ${report.summary.warnings} אזהרות`
    );
    res.json({ month, season, at: new Date(), ...report });
  } catch (error) {
    console.error('❌ [audit] error:', error);
    res.status(500).json({ message: error.message });
  }
});

// GET /api/scores/version - "גרסת" הניקוד: מתי חושב לאחרונה ניקוד בשבוע כלשהו.
// האפליקציה בודקת אותה מדי חצי דקה כשהיא פתוחה, ומרעננת את הטבלאות כשהיא
// משתנה - כך משחק שהסתיים בזמן שמישהו באפליקציה מופיע בטבלה בלי לצאת ולחזור.
// שאילתה זעירה (שדה אחד, מסמך אחד), כדי שבדיקה תכופה לא תעמיס
router.get('/version', async (req, res) => {
  try {
    const { leagueFilter } = require('../services/leagueScope');
    const w = await Week.findOne({ scoresCalculatedAt: { $ne: null }, ...leagueFilter(req) }, 'scoresCalculatedAt')
      .sort({ scoresCalculatedAt: -1 }).lean();
    res.set('Cache-Control', 'no-store');
    res.json({ v: w?.scoresCalculatedAt ? new Date(w.scoresCalculatedAt).getTime() : 0 });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/leaderboard', async (req, res) => {
  try {
    // רק שבועות הליגה ורק חבריה (services/leagueScope)
    const { leagueWeekIds, playersFilter } = require('../services/leagueScope');
    const scoped = !req.league?.all;
    const weekIds = scoped ? await leagueWeekIds(req) : null;
    const players = scoped ? await User.find(await playersFilter(req, { includeBot: true }), '_id').lean() : null;
    const scores = await Score.aggregate([
      ...(scoped ? [{ $match: { weekId: { $in: weekIds }, userId: { $in: players.map((p) => p._id) } } }] : []),
      {
        $group: {
          _id: '$userId',
          totalScore: { $sum: '$weeklyScore' }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          // רק מה שהטבלה מציגה. בלי זה חזרה כל הרשומה, כולל הסיסמה המוצפנת
          pipeline: [{ $project: { name: 1, role: 1, theme: 1, avatar: 1 } }],
          as: 'user'
        }
      },
      {
        $unwind: '$user'
      },
      {
        // תיקון: סנן רק שחקנים (לא אדמינים)
        $match: {
          'user.role': { $ne: 'admin' }
        }
      },
      {
        $sort: { totalScore: -1 }
      }
    ]);
    
    // מי שמשתתף החודש ועוד לא הימר אף פעם - בסוף הטבלה, עם 0
    const has = new Set(scores.map((row) => String(row._id)));
    const waiting = (await require('../services/participants').participants(req)).filter((p) => !has.has(String(p._id)));
    res.json([
      ...scores.map((row) => ({ ...row, totalScore: round1(row.totalScore) })),
      ...waiting.map((p) => ({ _id: p._id, totalScore: 0, user: p }))
    ]);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// מי משתתף בחודש (נוכחי או עתידי), גם מי שעוד לא הימר - לטבלה החודשית והעונתית
router.get('/participants', requireUser, async (req, res) => {
  try {
    const list = await require('../services/participants').participants(req, { month: req.query.month, season: String(req.query.season || '') });
    res.json(list.map((p) => ({ userId: p._id, name: p.name })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/scores/standing/:userId - המקום שלי בטבלה החודשית, לכותרת.
// אותם כללים כמו לשונית "חודשי" (services/standing.js)
router.get('/standing/:userId', async (req, res) => {
  try {
    const { computeStanding } = require('../services/standing');
    const { leagueFilter, playersFilter } = require('../services/leagueScope');
    const scope = leagueFilter(req);
    const weeks = await Week.find({ active: true, ...scope }, 'month season createdAt active').lean();
    if (weeks.length === 0) return res.json(null);
    const peek = computeStanding({ weeks, scores: [], userId: req.params.userId });
    const [players, exclusions, scores] = await Promise.all([
      // רק שחקני הליגה: הטבלה מדלגת על ניקוד של משתמש שנמחק ועל מנהלים
      User.find(await playersFilter(req), '_id').lean(),
      MonthExclusion.find({ month: peek.month, season: peek.season, ...scope }, 'userId').lean(),
      Score.find(req.league?.all ? {} : { weekId: { $in: await Week.find(scope).distinct('_id') } }, 'userId weekId weeklyScore').lean()
    ]);
    const playerIds = new Set(players.map((a) => String(a._id)));
    res.json(computeStanding({
      weeks,
      scores: scores.filter((sc) => sc.userId && playerIds.has(String(sc.userId))),
      excludedUserIds: exclusions.map((e) => e.userId),
      participantIds: (await require('../services/participants').participants(req, peek)).map((p) => p._id),
      userId: req.params.userId
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get detailed scores - חדש!
router.get('/detailed', async (req, res) => {
  try {
    const { leagueWeekIds, playersFilter } = require('../services/leagueScope');
    const q = req.league?.all ? {} : {
      weekId: { $in: await leagueWeekIds(req) },
      userId: { $in: (await User.find(await playersFilter(req, { includeBot: true }), '_id').lean()).map((p) => p._id) }
    };
    const scores = await Score.find(q)
      .populate('userId', 'name email role')
      .populate('weekId', 'name month')
      .sort({ 'weekId.month': 1, 'weekId.createdAt': 1 });
    
    // סנן רק שחקנים (לא אדמינים)
    const playerScores = scores.filter(score => 
      score.userId && score.userId.role !== 'admin'
    );
    
    res.json(playerScores);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;