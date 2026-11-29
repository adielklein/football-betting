// השהיה אוטומטית של ליגה פרטית נטושה: בלי שבוע חדש ובלי הימור במשך
// idleDays (הגדרה במסך המערכת, ברירת מחדל 60). הליגה לא נמחקת - רק נעלמת
// מהשחקנים עד שהמנהל הראשי מפעיל אותה מחדש. הליגה הראשית אף פעם לא מושהית.

// פעילות אחרונה של ליגה: השבוע האחרון שנוצר או ההימור האחרון בה
const isIdle = ({ createdAt, lastWeekAt, lastBetAt }, idleDays, now = Date.now()) => {
  const last = Math.max(...[createdAt, lastWeekAt, lastBetAt].filter(Boolean).map((d) => new Date(d).getTime()), 0);
  return last > 0 && now - last > idleDays * 86400000;
};

const pauseIdleLeagues = async () => {
  const PrivateLeague = require('../models/PrivateLeague');
  const Week = require('../models/Week');
  const Bet = require('../models/Bet');
  const { getSetting } = require('./appSettings');
  const { idleDays } = await getSetting('leagueCreation');
  const leagues = await PrivateLeague.find({ isMain: { $ne: true }, active: { $ne: false } }).lean();
  let paused = 0;
  for (const lg of leagues) {
    const weeks = await Week.find({ privateLeagueId: lg._id }, '_id createdAt').sort({ createdAt: -1 }).lean();
    const lastBet = weeks.length ? await Bet.findOne({ weekId: { $in: weeks.map((w) => w._id) } }, 'updatedAt').sort({ updatedAt: -1 }).lean() : null;
    if (isIdle({ createdAt: lg.createdAt, lastWeekAt: weeks[0]?.createdAt, lastBetAt: lastBet?.updatedAt }, idleDays)) {
      await PrivateLeague.updateOne({ _id: lg._id }, { $set: { active: false } });
      console.log(`💤 [leagues] "${lg.name}" הושהתה - אין פעילות ${idleDays} ימים`);
      paused++;
    }
  }
  return paused;
};

module.exports = { isIdle, pauseIdleLeagues };
