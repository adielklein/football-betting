const express = require('express');
const Bet = require('../models/Bet');
const Match = require('../models/Match');
const Week = require('../models/Week');
const User = require('../models/User'); // 🆕 נוסף לבדיקת תפקיד משתמש
const { logAdminAction } = require('../services/auditService');
const { logActivity, logBet } = require('../services/activityLog');
const { weekInScope, isMember } = require('../services/leagueScope');
const { requireUser } = require('../middleware/requireAdmin');
const { isMatchOpen, redactBets, lockModeOf } = require('../services/betLock');
const router = express.Router();
const { isEligible, validGuess } = require('../services/extraTime');

// ההימור השתנה: ניחוש ההארכה נשאר רק אם הוא עוד מתאים (תיקו, ושערים לא יורדים)
const dropStaleExtraTime = (prevBet, prediction) =>
  (prevBet?.extraTime && !validGuess(prediction, prevBet.extraTime) ? { $unset: { extraTime: 1 } } : {});

// הימורים של אחרים על משחק שעוד לא התחיל לא נחשפים (services/betLock.js).
// מי מבקש - מהטוקן (authenticate רץ על כל בקשה); מנהל רואה הכל
// המשחק שמוצמד לכל הימור - בלי היומן הפנימי של הסריקה החיה (עד 40 רשומות
// למשחק) ובלי רשימת ההתראות שנשלחו. הם הוכפלו בכל הימור: בשבוע של 25 שחקנים
// ו-12 משחקים - 300 עותקים, והתשובה של "כל ההימורים" התנפחה למגה ויותר
const MATCH_FIELDS = '-liveLog -notifiedEvents';

const redactForViewer = async (req, bets, weekId) => {
  const [week, matches] = await Promise.all([
    Week.findById(weekId).lean(),
    Match.find({ weekId }, 'fullDate weekId').lean()
  ]);
  if (!week) return bets;
  return redactBets(bets, {
    week,
    matchesById: new Map(matches.map((m) => [String(m._id), m])),
    viewerId: req.authUser ? String(req.authUser._id) : null,
    isAdmin: req.authUser?.role === 'admin'
  });
};

// שערים: מספר שלם 0-20, כמו במודל (עדכון ישיר לא מפעיל את הבדיקה של המודל)
const cleanPrediction = (p) => {
  const g = (v) => (/^\d{1,2}$/.test(String(v ?? '')) && Number(v) <= 20 ? Number(v) : null);
  const a = g(p?.team1Goals), b = g(p?.team2Goals);
  return a == null || b == null ? null : { team1Goals: a, team2Goals: b };
};

// למה אי אפשר להמר על המשחק עכשיו (null = אפשר). הסיבה באנגלית - האפליקציה
// מתרגמת לפי מילים (BettingInterface: FRIENDLY_ERRORS)
const closedReason = async (week, match) => {
  if (!week.active) return 'This week is not active';
  const weekMatches = await Match.find({ weekId: week._id }, 'fullDate').lean();
  // משחק שהתחיל או שיש לו תוצאה סגור תמיד, גם אם מנהל ליגה הפעיל את השבוע
  // מחדש עם שעת נעילה עתידית
  const kickoff = match.fullDate ? new Date(match.fullDate).getTime() : null;
  if (match.result?.team1Goals != null || (kickoff && Date.now() >= kickoff)) return 'This match has already started - betting is locked';
  if (isMatchOpen(week, match, weekMatches)) return null;
  if (lockModeOf(week) === 'match') return 'This match has already started - betting is locked';
  return 'Betting time has expired for this week';
};

// Get user bets for a week
router.get('/user/:userId/week/:weekId', async (req, res) => {
  try {
    if (!(await weekInScope(req, req.params.weekId, '_id privateLeagueId'))) return res.json([]);
    const { boostKeys, markBoosts } = require('../services/leagueRules');
    const [bets, keys] = await Promise.all([
      Bet.find({ userId: req.params.userId, weekId: req.params.weekId }).populate('matchId', MATCH_FIELDS).lean(),
      boostKeys(req.params.weekId)
    ]);
    res.json(await redactForViewer(req, markBoosts(bets, keys), req.params.weekId));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get all bets for a week (admin view)
router.get('/week/:weekId', async (req, res) => {
  try {
    if (!(await weekInScope(req, req.params.weekId, '_id privateLeagueId'))) return res.json([]);
    const { boostKeys, markBoosts } = require('../services/leagueRules');
    const [bets, keys] = await Promise.all([
      Bet.find({ weekId: req.params.weekId })
        .populate('userId', 'name email role')
        .populate('matchId', MATCH_FIELDS)
        .lean(),
      boostKeys(req.params.weekId)
    ]);
    res.json(await redactForViewer(req, markBoosts(bets, keys), req.params.weekId));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ── ייבוא הימורים מליגה אחרת ──────────────────────────────────────
// אותו משחק אמיתי יכול להיות בכמה ליגות פרטיות. מי שכבר הימר עליו בליגה
// אחת יכול להעתיק את ההימור לליגה אחרת שלו - רק למשחקים שעוד פתוחים ושעוד
// אין לו עליהם הימור (אלא אם ביקש לדרוס). אחרי ההעתקה כל הימור עצמאי.
// זיהוי משחק: מזהה 365, ואם אין - שמות הקבוצות והתאריך.
const sameRealMatch = (a, b) => (a.externalId && b.externalId
  ? String(a.externalId) === String(b.externalId)
  : a.team1 === b.team1 && a.team2 === b.team2 && String(a.date || '') === String(b.date || ''));

const findImportable = async (user, week) => {
  const Membership = require('../models/Membership');
  const PrivateLeague = require('../models/PrivateLeague');
  const mine = await Membership.find({ userId: user._id, active: true }, 'privateLeagueId').lean();
  const otherLeagues = mine.map((m) => m.privateLeagueId).filter((id) => String(id) !== String(week.privateLeagueId));
  if (!otherLeagues.length) return [];

  const weekMatches = await Match.find({ weekId: week._id }).lean();
  const open = [];
  for (const m of weekMatches) if (!(await closedReason(week, m))) open.push(m);
  if (!open.length) return [];
  const myHere = new Set((await Bet.find({ userId: user._id, weekId: week._id }, 'matchId').lean()).map((b) => String(b.matchId)));

  // ההימורים שלי בליגות האחרות, על משחקים באותם ימים
  const otherWeeks = await Week.find({ privateLeagueId: { $in: otherLeagues } }, '_id privateLeagueId').lean();
  const weekLeague = new Map(otherWeeks.map((w) => [String(w._id), String(w.privateLeagueId)]));
  const myBets = await Bet.find({ userId: user._id, weekId: { $in: otherWeeks.map((w) => w._id) } }).populate('matchId', MATCH_FIELDS).lean();
  const leagues = await PrivateLeague.find({ _id: { $in: otherLeagues } }, 'name emoji').lean();
  const lgBy = new Map(leagues.map((l) => [String(l._id), l]));

  const bySource = new Map();
  for (const target of open) {
    for (const b of myBets) {
      if (!b.matchId || !sameRealMatch(target, b.matchId)) continue;
      const lid = weekLeague.get(String(b.weekId));
      if (!bySource.has(lid)) bySource.set(lid, { leagueId: lid, name: lgBy.get(lid)?.name || '', emoji: lgBy.get(lid)?.emoji || '', items: [] });
      bySource.get(lid).items.push({
        matchId: String(target._id), team1: target.team1, team2: target.team2,
        prediction: b.prediction, hasBet: myHere.has(String(target._id))
      });
      break;
    }
  }
  return [...bySource.values()].filter((s) => s.items.length);
};

router.get('/importable/:weekId', requireUser, async (req, res) => {
  try {
    const week = await weekInScope(req, req.params.weekId);
    if (!week || !req.authUser || req.authUser.role === 'admin') return res.json({ sources: [] });
    const sources = await findImportable(req.authUser, week);
    res.json({ sources: sources.map((s) => ({ ...s, newCount: s.items.filter((i) => !i.hasBet).length })) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/import/:weekId', requireUser, async (req, res) => {
  try {
    const week = await weekInScope(req, req.params.weekId);
    if (!week || !req.authUser || req.authUser.role === 'admin') return res.status(404).json({ message: 'השבוע לא נמצא' });
    if (!(await isMember(req.authUser._id, week.privateLeagueId))) return res.status(404).json({ message: 'השבוע לא נמצא' });
    const overwrite = !!req.body?.overwrite;
    const src = (await findImportable(req.authUser, week)).find((s) => s.leagueId === String(req.body?.fromLeagueId || ''));
    if (!src) return res.json({ imported: 0 });
    let imported = 0;
    for (const it of src.items) {
      if (it.hasBet && !overwrite) continue;
      await Bet.findOneAndUpdate(
        { userId: req.authUser._id, matchId: it.matchId },
        { $set: { prediction: { team1Goals: it.prediction.team1Goals, team2Goals: it.prediction.team2Goals }, weekId: week._id, updatedAt: new Date() }, $unset: { extraTime: 1 } },
        { upsert: true }
      );
      imported++;
    }
    if (imported) logActivity({ user: req.authUser, action: 'bets_import', details: `${imported} הימורים מ${src.name}`, weekId: week._id });
    res.json({ imported });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/bets/:id/react { emoji } - תגובה על הימור של מישהו אחר. רק אחרי
// שהמשחק ננעל (לפני כן ההימור מוסתר), ולא על הימור של עצמך. אותו אימוג'י
// שוב מבטל. בעל ההימור מקבל התראה - פעם אחת לכל מגיב על כל הימור
router.post('/:id/react', requireUser, async (req, res) => {
  try {
    const { REACTIONS, applyReaction, summarize } = require('../services/betReactions');
    const { isMatchLocked } = require('../services/betLock');
    const emoji = req.body?.emoji;
    if (!REACTIONS.includes(emoji)) return res.status(400).json({ message: 'תגובה לא מוכרת' });
    const me = req.authUser;
    const bet = await Bet.findById(req.params.id);
    if (!bet) return res.status(404).json({ message: 'ההימור לא נמצא' });
    if (String(bet.userId) === String(me._id)) return res.status(400).json({ message: 'אי אפשר להגיב על ההימור של עצמך' });
    const [week, match, weekMatches] = await Promise.all([
      Week.findById(bet.weekId).lean(),
      Match.findById(bet.matchId).lean(),
      Match.find({ weekId: bet.weekId }, 'fullDate').lean()
    ]);
    // רק חבר בליגה של השבוע מגיב
    if (week && week.privateLeagueId && !(await isMember(me._id, week.privateLeagueId))) {
      return res.status(404).json({ message: 'ההימור לא נמצא' });
    }
    if (!week || !match || !isMatchLocked(week, match, weekMatches)) {
      return res.status(400).json({ message: 'אפשר להגיב רק אחרי שהמשחק התחיל' });
    }

    const { reactions, added } = applyReaction(bet.reactions || [], me._id, emoji);
    const mine = reactions.find((r) => String(r.userId) === String(me._id));
    const notify = added && mine && !mine.notified;
    if (notify) mine.notified = true;
    bet.reactions = reactions;
    await bet.save();

    if (notify) {
      try {
        const { sendNotificationToUsers } = require('../services/pushNotifications');
        const p = bet.prediction || {};
        await sendNotificationToUsers(
          [bet.userId],
          `${emoji} תגובה מ${me.name} על ההימור שלך`,
          `${match.team1} ${p.team1Goals}-${p.team2Goals} ${match.team2}`,
          { type: 'bet_reaction', url: `/#/betting?week=${bet.weekId}&match=${bet.matchId}`, dedupeKey: `react:${bet._id}:${me._id}` }
        );
      } catch (e) {
        console.warn('reaction push failed:', e.message);
      }
    }

    {
      const owner = await User.findById(bet.userId, 'name').lean();
      logActivity({
        user: me, action: added ? 'reaction_add' : 'reaction_remove',
        details: `${emoji} ${added ? 'על' : 'בוטל על'} ההימור של ${owner?.name || '?'} · ${match.team1} - ${match.team2}`,
        matchId: match._id, weekId: bet.weekId, meta: { emoji, toUserId: bet.userId }
      });
    }

    res.json({ reactions: summarize(reactions, me._id) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create or update bet
// כללי הליגה המיוחדים שבתוקף בשבוע (services/leagueRules.js). null = אין
router.get('/rules/:weekId', async (req, res) => {
  try {
    const { rulesOfWeek } = require('../services/leagueRules');
    res.json({ rules: await rulesOfWeek(req.params.weekId) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 🚀 משחק הבוסט שלי בשבוע (null = עוד לא נבחר)
router.get('/boost/:weekId', requireUser, async (req, res) => {
  try {
    const Boost = require('../models/Boost');
    const b = await Boost.findOne({ userId: req.authUser._id, weekId: req.params.weekId }, 'matchId').lean();
    res.json({ matchId: b ? String(b.matchId) : null });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 🚀 בחירת משחק הבוסט של השבוע (כלל ליגה): משחק אחד, גם כזה שעוד לא הימרו
// עליו (למי שמתכנן מראש). אפשר להחליף עד שמשחק הבוסט הנוכחי מתחיל, ורק
// למשחק שעוד פתוח. matchId: null - ביטול. מנהל עוקף את הנעילה, כמו בהימורים
router.post('/boost', requireUser, async (req, res) => {
  try {
    const Boost = require('../models/Boost');
    const me = req.authUser;
    const isAdmin = me.role === 'admin';
    const userId = String(req.body.userId || me._id);
    if (!isAdmin && userId !== String(me._id)) return res.status(403).json({ message: 'אפשר לבחור בוסט רק לעצמך' });
    const week = await Week.findById(req.body.weekId);
    if (!week) return res.status(404).json({ message: 'Week not found' });
    if (!isAdmin && week.privateLeagueId && !(await isMember(me._id, week.privateLeagueId))) return res.status(404).json({ message: 'Week not found' });
    const { rulesOfWeek } = require('../services/leagueRules');
    const rules = await rulesOfWeek(week);
    if (!rules?.boost) return res.status(400).json({ message: 'אין משחק בוסט בשבוע הזה' });

    const matchId = req.body.matchId ? String(req.body.matchId) : null;
    const current = await Boost.findOne({ userId, weekId: week._id }).lean();
    if (current && String(current.matchId) === matchId) return res.json({ matchId });

    if (!isAdmin && current) {
      const cm = await Match.findById(current.matchId).lean();
      if (cm && await closedReason(week, cm)) return res.status(400).json({ message: 'משחק הבוסט כבר התחיל - אי אפשר להעביר את הבוסט' });
    }
    let m = null;
    if (matchId) {
      m = await Match.findById(matchId).lean();
      if (!m || String(m.weekId) !== String(week._id)) return res.status(404).json({ message: 'Match not found' });
      if (!isAdmin && await closedReason(week, m)) return res.status(400).json({ message: 'המשחק כבר התחיל - אי אפשר לשים עליו בוסט' });
      await Boost.findOneAndUpdate({ userId, weekId: week._id }, { $set: { matchId: m._id, updatedAt: new Date() } }, { upsert: true });
    } else {
      await Boost.deleteOne({ userId, weekId: week._id });
    }
    if (String(userId) === String(me._id)) {
      logActivity({ user: me, action: 'boost', details: m ? `🚀 ${m.team1} - ${m.team2}` : '🚀 הבוסט בוטל', matchId: matchId || undefined, weekId: week._id });
    }
    res.json({ matchId });
  } catch (error) {
    console.error('Error in boost:', error);
    res.status(500).json({ message: error.message });
  }
});

// ⏳ הימור הארכה (כלל ליגה): מי שהימר תיקו במשחק נוקאאוט עם הארכה מנחש גם את
// התוצאה בסוף ההארכה. guess: null - הסרה. אותה נעילה כמו ההימור עצמו
router.post('/extra-time', requireUser, async (req, res) => {
  try {
    const me = req.authUser;
    const { matchId, guess } = req.body;
    const match = await Match.findById(matchId).lean();
    const week = match && await Week.findById(match.weekId);
    if (!week || (week.privateLeagueId && me.role !== 'admin' && !(await isMember(me._id, week.privateLeagueId)))) {
      return res.status(404).json({ message: 'המשחק לא נמצא' });
    }
    const reason = await closedReason(week, match);
    if (reason) return res.status(400).json({ message: 'המשחק כבר נסגר להימורים' });
    const key = { userId: me._id, matchId: match._id };
    if (guess == null) {
      await Bet.updateOne(key, { $unset: { extraTime: 1 } });
      return res.json({ extraTime: null });
    }
    const { rulesOfWeek } = require('../services/leagueRules');
    if (!(await rulesOfWeek(week))?.extraTime || !isEligible(match)) return res.status(400).json({ message: 'אין הימור הארכה במשחק הזה' });
    const extraTime = { team1Goals: Number(guess.team1Goals), team2Goals: Number(guess.team2Goals) };
    const bet = await Bet.findOne(key, 'prediction').lean();
    if (!bet || !validGuess(bet.prediction, extraTime)) {
      return res.status(400).json({ message: 'הימור הארכה אפשרי רק על תיקו, ועם תוצאה שלא נמוכה ממנו' });
    }
    // התנאי על ההימור עצמו: אם הוא השתנה בינתיים, הניחוש לא נשמר עליו
    const w = await Bet.updateOne({ ...key, 'prediction.team1Goals': bet.prediction.team1Goals, 'prediction.team2Goals': bet.prediction.team2Goals }, { $set: { extraTime } });
    if (!w.matchedCount) return res.status(409).json({ message: 'ההימור השתנה, צריך לנחש שוב' });
    logActivity({ user: me, action: 'extra_time', details: `⏳ ${match.team1} ${extraTime.team1Goals} - ${extraTime.team2Goals} ${match.team2} בסוף ההארכה`, matchId: match._id, weekId: week._id });
    res.json({ extraTime });
  } catch (error) {
    console.error('Error in extra-time bet:', error);
    res.status(500).json({ message: error.message });
  }
});

router.post('/', requireUser, async (req, res) => {
  try {
    const { userId, matchId, weekId, team1Goals, team2Goals } = req.body;

    // מי מבקש - מהטוקן בלבד. עד עכשיו זה נלקח מ-requestedByUserId שבבקשה,
    // כך שכל אחד יכול היה להמר בשם אחר, ועם מזהה של אדמין גם לעקוף נעילה
    const requesterUser = req.authUser;
    if (!requesterUser) return res.status(401).json({ message: 'נדרשת התחברות' });
    const isAdmin = requesterUser.role === 'admin';
    const requestedByUserId = String(requesterUser._id);
    if (!isAdmin && String(userId) !== requestedByUserId) {
      return res.status(403).json({ message: 'אפשר להמר רק בשם עצמך' });
    }
    
    console.log(`🔍 בדיקת הרשאות: מבקש ${requesterUser?.name}, תפקיד: ${requesterUser?.role}, אדמין: ${isAdmin}`);
    console.log(`🎯 הימור עבור שחקן: ${userId}, מבקש: ${requestedByUserId}`);
    
    // השבוע נלקח מהמשחק עצמו ולא ממה שהלקוח שלח - כדי שאי אפשר יהיה להמר
    // על משחק סגור בשם שבוע אחר שעוד פתוח
    const match = await Match.findById(matchId).lean();
    if (!match) return res.status(404).json({ message: 'Match not found' });
    const week = await Week.findById(match.weekId || weekId);
    if (!week) {
      return res.status(404).json({ message: 'Week not found' });
    }

    // מהמרים רק בליגה שחברים בה - לפי הליגה של השבוע, לא לפי מה שהלקוח שלח
    if (!isAdmin && week.privateLeagueId && !(await isMember(requesterUser._id, week.privateLeagueId))) {
      return res.status(404).json({ message: 'Match not found' });
    }

    // אדמין מחורג מכל בדיקות הנעילה
    if (!isAdmin) {
      const reason = await closedReason(week, match);
      if (reason) {
        console.log(`🔒 Bet blocked - ${week.name} / ${match.team1}-${match.team2}: ${reason}`);
        logActivity({ user: requesterUser, action: 'bet_blocked', details: `${match.team1} - ${match.team2}: ${reason}`, matchId: match._id, weekId: week._id });
        return res.status(400).json({ message: reason });
      }
    } else {
      console.log(`👑 Admin override: ${requesterUser.name} can edit bets even if week is locked`);
    }
    
    const prediction = cleanPrediction({ team1Goals, team2Goals });
    if (!prediction) return res.status(400).json({ message: 'תוצאה לא תקינה' });
    
    // אם הגענו עד כאן - הדימור מורשה
    console.log(`✅ Bet allowed for user ${userId} on week ${week.name}${isAdmin ? ` (REQUESTED BY ADMIN: ${requesterUser.name})` : ''}`);

    // מה היה קודם - ליומן הפעילות ("מ-1:1 ל-2:1")
    const prevBet = await Bet.findOne({ userId, matchId }, 'prediction extraTime').lean();

    // Update existing bet or create new one
    const bet = await Bet.findOneAndUpdate(
      { userId, matchId },
      { $set: { prediction, weekId: week._id, updatedAt: new Date() }, ...dropStaleExtraTime(prevBet, prediction) },
      { upsert: true, returnDocument: 'after' }
    );

    // יומן פעילות - כשהשחקן מהמר בעצמו (עריכה של מנהל נרשמת ביומן הפעולות)
    if (requestedByUserId === String(userId)) {
      logBet({ user: requesterUser, match, weekId: week._id, leagueId: week.privateLeagueId, prev: prevBet?.prediction, next: prediction });
    }

    // Audit log - כשאדמין משנה הימור של שחקן אחר
    if (isAdmin && requestedByUserId && requestedByUserId !== userId) {
      const player = await User.findById(userId);
      const match = await Match.findById(matchId);
      logAdminAction(requestedByUserId, 'עדכון הימור של שחקן', `${player?.name}: ${match?.team1} ${team1Goals} - ${team2Goals} ${match?.team2}`, { playerId: userId, matchId, weekId });
    }

    if (await recalcIfScored(matchId, week._id)) return res.json(await Bet.findById(bet._id));
    res.json(bet);
  } catch (error) {
    console.error('Error in bet creation:', error);
    res.status(500).json({ message: error.message });
  }
});

// הימור שהשתנה על משחק שכבר יש לו תוצאה (מנהל תיקן אחרי הסיום): הניקוד של
// השבוע מחושב מחדש מיד, בשקט - בלי matchIds, כך שלא יוצאות התראות לשחקנים.
// בלי זה ההימור נשמר עם הנקודות של ההימור הקודם (קרה: בול שהוצג כ-0)
async function recalcIfScored(matchId, weekId) {
  try {
    const m = await Match.findById(matchId, 'result weekId').lean();
    if (!m || !m.result || m.result.team1Goals == null || m.result.team2Goals == null) return false;
    const { INTERNAL_TOKEN } = require('../middleware/requireAdmin');
    const r = await fetch(`http://127.0.0.1:${process.env.PORT || 5000}/api/scores/calculate/${m.weekId || weekId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': INTERNAL_TOKEN },
      body: '{}'
    });
    console.log(`🔁 הימור השתנה אחרי התוצאה - ניקוד השבוע חושב מחדש (${r.status})`);
    return r.ok;
  } catch (e) {
    console.warn('⚠️ חישוב ניקוד אחרי שינוי הימור נכשל:', e.message);
    return false;
  }
}

// Update bet (עם חריגה לאדמין)
router.patch('/:id', requireUser, async (req, res) => {
  try {
    const prediction = cleanPrediction(req.body?.prediction);
    if (!prediction) return res.status(400).json({ message: 'תוצאה לא תקינה' });
    
    // מצא את הדימור הקיים
    const existingBet = await Bet.findById(req.params.id)
      .populate('weekId')
      .populate('userId'); // לבדיקת תפקיד הבעל המקורי של ההימור
    
    if (!existingBet) {
      return res.status(404).json({ message: 'Bet not found' });
    }
    
    const week = existingBet.weekId;
    const betOwner = existingBet.userId;
    
    // מי מבקש - מהטוקן בלבד, כמו ביצירת הימור
    const requesterUser = req.authUser;
    if (!requesterUser) return res.status(401).json({ message: 'נדרשת התחברות' });
    const isAdmin = requesterUser.role === 'admin';
    if (!isAdmin && String(betOwner?._id) !== String(requesterUser._id)) {
      return res.status(403).json({ message: 'אפשר לשנות רק הימור של עצמך' });
    }
    const requestedByUserId = String(requesterUser._id);
    
    console.log(`🔍 עדכון הימור: בעלים ${betOwner?.name}, מבקש ${requesterUser?.name}, תפקיד מבקש: ${requesterUser?.role}, אדמין: ${isAdmin}`);
    
    if (!isAdmin && week?._id && week.privateLeagueId && !(await isMember(requesterUser._id, week.privateLeagueId))) {
      return res.status(404).json({ message: 'Bet not found' });
    }

    // אדמין מחורג מכל בדיקות הנעילה
    if (!isAdmin) {
      const match = await Match.findById(existingBet.matchId).lean();
      const reason = match ? await closedReason(week, match) : 'Match not found';
      if (reason) {
        console.log(`🔒 Bet update blocked - ${week.name}: ${reason}`);
        logActivity({ user: requesterUser, action: 'bet_blocked', details: match ? `${match.team1} - ${match.team2}: ${reason}` : reason, matchId: existingBet.matchId, weekId: week?._id });
        return res.status(400).json({ message: reason });
      }
    } else {
      console.log(`👑 Admin override: ${requesterUser.name} can update bets even if week is locked`);
    }
    
    const bet = await Bet.findByIdAndUpdate(
      req.params.id,
      { $set: { prediction, updatedAt: new Date() }, ...dropStaleExtraTime(existingBet, prediction) },
      { returnDocument: 'after' }
    );
    
    console.log(`✅ Bet update allowed for bet ${req.params.id}${isAdmin ? ` (REQUESTED BY ADMIN: ${requesterUser.name})` : ''}`);

    if (String(betOwner?._id) === requestedByUserId) {
      const m = await Match.findById(existingBet.matchId, 'team1 team2').lean();
      logBet({ user: requesterUser, match: m, weekId: week?._id, leagueId: week?.privateLeagueId, prev: existingBet.prediction, next: prediction });
    }

    // Audit log - כשאדמין מעדכן הימור
    if (isAdmin && requestedByUserId !== String(betOwner._id)) {
      const match = await Match.findById(existingBet.matchId);
      logAdminAction(requestedByUserId, 'עדכון הימור של שחקן', `${betOwner?.name}: ${match?.team1} ${prediction.team1Goals} - ${prediction.team2Goals} ${match?.team2}`, { betId: req.params.id, playerId: betOwner._id });
    }

    if (await recalcIfScored(existingBet.matchId, week?._id)) return res.json(await Bet.findById(bet._id));
    res.json(bet);
  } catch (error) {
    console.error('Error in bet update:', error);
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;