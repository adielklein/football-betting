// מחיקת ליגה פרטית - בשני שלבים:
// 1. מחיקה רכה (מנהל הליגה או המנהל הראשי): הליגה נעלמת מיד לכל החברים,
//    ונשארת במסד לשחזור. purgeAt = מתי תימחק סופית, או null אם ההגדרה היא
//    "מחיקה סופית רק באישור" (ואז היא לא נמחקת לבד אף פעם).
// 2. מחיקה סופית: כל מה שבליגה - שבועות, משחקים, הימורים, ניקוד, משתתפים
//    חודשיים, חברויות ותמונה. אוטומטית ב-purgeAt, או מיד באישור המנהל הראשי.
const DAY = 86400000;

// מתי תימחק סופית ליגה שנמחקה עכשיו
const purgeDateFor = (settings, now = Date.now()) => (settings.requireApproval ? null : new Date(now + settings.graceDays * DAY));

const softDelete = async (league, userId) => {
  const PrivateLeague = require('../models/PrivateLeague');
  const { getSetting } = require('./appSettings');
  const settings = await getSetting('leagueDeletion');
  const purgeAt = purgeDateFor(settings);
  await PrivateLeague.updateOne({ _id: league._id }, { $set: { deletedAt: new Date(), deletedBy: userId || null, purgeAt, active: false, inviteOpen: false } });
  return purgeAt;
};

const restore = async (leagueId) => {
  const PrivateLeague = require('../models/PrivateLeague');
  return PrivateLeague.findByIdAndUpdate(leagueId, { $set: { deletedAt: null, deletedBy: null, purgeAt: null, active: true } }, { returnDocument: 'after' }).lean();
};

// מחיקה סופית של ליגה וכל מה שבה
const purge = async (leagueId) => {
  const PrivateLeague = require('../models/PrivateLeague');
  const lg = await PrivateLeague.findById(leagueId).lean();
  if (!lg || lg.isMain) return null;
  const Week = require('../models/Week');
  const Match = require('../models/Match');
  const Bet = require('../models/Bet');
  const Score = require('../models/Score');
  const weekIds = await Week.find({ privateLeagueId: lg._id }).distinct('_id');
  const counts = {
    bets: (await Bet.deleteMany({ weekId: { $in: weekIds } })).deletedCount,
    scores: (await Score.deleteMany({ weekId: { $in: weekIds } })).deletedCount,
    matches: (await Match.deleteMany({ weekId: { $in: weekIds } })).deletedCount,
    weeks: (await Week.deleteMany({ _id: { $in: weekIds } })).deletedCount
  };
  await require('../models/MonthExclusion').deleteMany({ privateLeagueId: lg._id });
  await require('../models/Membership').deleteMany({ privateLeagueId: lg._id });
  await require('../models/LeagueImage').deleteMany({ privateLeagueId: lg._id });
  await require('../models/User').updateMany({ lastLeagueId: lg._id }, { $set: { lastLeagueId: null } });
  await PrivateLeague.deleteOne({ _id: lg._id });
  console.log(`🗑️ [leagues] "${lg.name}" נמחקה סופית: ${JSON.stringify(counts)}`);
  return { name: lg.name, ...counts };
};

// רץ פעם ביום: מוחק סופית ליגות שהגיע זמנן
const purgeDue = async (now = new Date()) => {
  const PrivateLeague = require('../models/PrivateLeague');
  const due = await PrivateLeague.find({ deletedAt: { $ne: null }, purgeAt: { $ne: null, $lte: now }, isMain: { $ne: true } }, '_id').lean();
  for (const lg of due) await purge(lg._id).catch((e) => console.warn('🗑️ [leagues] מחיקה סופית נכשלה:', e.message));
  return due.length;
};

module.exports = { purgeDateFor, softDelete, restore, purge, purgeDue, DAY };
