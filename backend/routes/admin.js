const express = require('express');
const Week = require('../models/Week');
const Match = require('../models/Match');
const Bet = require('../models/Bet');
const Score = require('../models/Score');
const User = require('../models/User');
const MonthExclusion = require('../models/MonthExclusion');
const { requireAdmin } = require('../middleware/requireAdmin');
const { buildToday, buildWeekStatus } = require('../services/adminToday');
const providerHealth = require('../services/providerHealth');
const liveScores = require('../services/liveScores');

const router = express.Router();
const { requireLeagueManager, fromCurrentLeague, fromWeekParam } = require('../middleware/leagueManager');

// "היום" ופס השלבים של שבוע - גם למנהל זוטר, על הליגה שלו. כל השאר כאן -
// למנהל הראשי בלבד (router.use למטה)
router.get('/today', requireLeagueManager(fromCurrentLeague()), (req, res, next) => todayHandler(req, res, next));
router.get('/week/:weekId', requireLeagueManager(fromWeekParam('weekId')), (req, res, next) => weekHandler(req, res, next));
router.use(requireAdmin);

// כמה שבועות אחורה בודקים. שבוע ישן שעוד חסרה בו תוצאה כמעט תמיד בין
// האחרונים; מעבר לזה זה עניין ל"בדיקת ניקוד" של החודש
const RECENT_WEEKS = 4;

// כל מה ששבוע צריך כדי לחשב את המצב שלו, בכמה שאילתות לכל השבועות יחד
const loadWeekData = async (weeks) => {
  const weekIds = weeks.map((w) => w._id);
  const matches = await Match.find({ weekId: { $in: weekIds } }).lean();
  const months = [...new Set(weeks.map((w) => `${w.month}|${w.season}`))].map((k) => {
    const [month, season] = k.split('|');
    return { month: Number(month), season };
  });
  const [bets, scores, exclusions] = await Promise.all([
    Bet.find({ matchId: { $in: matches.map((m) => m._id) } }).lean(),
    Score.find({ weekId: { $in: weekIds } }).lean(),
    months.length ? MonthExclusion.find({ $or: months }).lean() : []
  ]);
  // כללי ליגה מיוחדים (בוסט וכו') - כדי שבדיקת הניקוד תחשב כמו החישוב עצמו
  const { rulesOfWeek, boostKeys, markBoosts } = require('../services/leagueRules');
  const rulesList = await Promise.all(weeks.map((w) => rulesOfWeek(w)));
  const boosted = markBoosts(bets, await boostKeys(weekIds));

  return weeks.map((week) => {
    const wid = String(week._id);
    const weekMatches = matches.filter((m) => String(m.weekId) === wid);
    const matchIds = new Set(weekMatches.map((m) => String(m._id)));
    return {
      rules: rulesList[weeks.indexOf(week)],
      week,
      matches: weekMatches,
      bets: boosted.filter((b) => matchIds.has(String(b.matchId))),
      scores: scores.filter((s) => String(s.weekId) === wid),
      exclusions: exclusions.filter((e) => e.month === week.month && e.season === week.season
        && (!week.privateLeagueId || String(e.privateLeagueId) === String(week.privateLeagueId)))
    };
  });
};

// leagueId: רק חברי הליגה הפרטית (ומנהלים, שלא נספרים כשחקנים ממילא)
const loadPeople = async (leagueId = null) => {
  const ids = leagueId ? await require('../services/leagueScope').memberIds(leagueId) : null;
  const users = await User.find(ids ? { $or: [{ _id: { $in: ids } }, { role: 'admin' }] } : {}, 'name role pushSettings').lean();
  return { users, players: users.filter((u) => u.role !== 'admin' && u.role !== 'bot') };
};

// 📋 היום: מה צריך לעשות עכשיו
async function todayHandler(req, res) {
  try {
    const { leagueFilter } = require('../services/leagueScope');
    const weeks = await Week.find(leagueFilter(req)).sort({ createdAt: -1 }).limit(RECENT_WEEKS).lean();
    const [weekData, people] = await Promise.all([loadWeekData(weeks), loadPeople(req.league?.all ? null : req.league?.id)]);
    res.json(buildToday({
      weekData,
      ...people,
      providers: providerHealth.snapshot(),
      liveBackoff: liveScores.backoffStatus()
    }));
  } catch (error) {
    console.error('❌ [admin/today] error:', error);
    res.status(500).json({ message: error.message });
  }
}

// מצב שבוע אחד - לפס השלבים במסך השבוע
async function weekHandler(req, res) {
  try {
    const week = await Week.findById(req.params.weekId).lean();
    if (!week) return res.status(404).json({ message: 'השבוע לא נמצא' });
    const [[data], people] = await Promise.all([loadWeekData([week]), loadPeople(week.privateLeagueId || null)]);
    res.json(buildWeekStatus({ ...data, ...people }));
  } catch (error) {
    console.error('❌ [admin/week] error:', error);
    res.status(500).json({ message: error.message });
  }
}

// 📦 שימוש במסד ובשרת מול התקרות של המסלול החינמי (services/dbUsage.js)
router.get('/usage', async (req, res) => {
  try {
    const { dbUsage, serverUsage } = require('../services/dbUsage');
    const { leagueHealth } = require('../services/leagueMigration');
    res.json({ db: await dbUsage(), server: serverUsage(), leagues: await leagueHealth().catch(() => null), now: new Date() });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
