// הסבה לליגות פרטיות: כל מה שהיה במערכת לפני (שחקנים, שבועות, משתתפים
// חודשיים, הודעות, יומנים) עובר ל"ליגה הראשית". רץ בכל עליית שרת, ובטוח
// להרצה חוזרת - כל צעד מטפל רק במה שעוד לא שויך. שום דבר לא נמחק.
//
// החלק של השחקנים רץ פעם אחת בלבד (מסומן ב-migrations): אחר כך מי שאין לו
// ליגה זה כי הוצא ממנה, ואסור להחזיר אותו אוטומטית.
const mongoose = require('mongoose');

const MAIN_NAME = 'הליגה הראשית';
const MIGRATION_KEY = 'private-leagues-v1';

let mainIdCache = null;

// הליגה הראשית - נוצרת אם עוד אין
const ensureMainLeague = async () => {
  const PrivateLeague = require('../models/PrivateLeague');
  let main = await PrivateLeague.findOne({ isMain: true });
  if (!main) {
    // McCannkey כבר משחק אצלכם היום - נשאר כך. הצטרפות בקישור סגורה: לליגה
    // הראשית מצרף רק המנהל הראשי
    main = await PrivateLeague.create({ name: MAIN_NAME, isMain: true, mccannkey: true, inviteOpen: false, emoji: '🏆' });
    console.log(`🏟️ [leagues] נוצרה "${MAIN_NAME}"`);
  }
  mainIdCache = main._id;
  return main;
};

// מזהה הליגה הראשית (מהזיכרון אחרי הפעם הראשונה)
const mainLeagueId = async () => mainIdCache || (await ensureMainLeague())._id;

const migrations = () => mongoose.connection.db.collection('migrations');

const runLeagueMigration = async () => {
  if (mongoose.connection.readyState !== 1) return null;
  const Week = require('../models/Week');
  const MonthExclusion = require('../models/MonthExclusion');
  const InAppNotification = require('../models/InAppNotification');
  const AuditLog = require('../models/AuditLog');
  const ActivityLog = require('../models/ActivityLog');
  const User = require('../models/User');
  const Membership = require('../models/Membership');

  const main = await ensureMainLeague();
  const none = { $in: [null] }; // גם שדה חסר וגם null
  const report = {};

  // שבוע בלי ליגה לא יכול להתקיים - בכל עלייה
  report.weeks = (await Week.updateMany({ privateLeagueId: none }, { $set: { privateLeagueId: main._id } })).modifiedCount;

  // משתתפים חודשיים: קודם להסיר את האינדקס הייחודי הישן (בלי ליגה), אחרת
  // אותו אדם לא יוכל להיות מוחרג באותו חודש בשתי ליגות
  try {
    const idx = await MonthExclusion.collection.indexes();
    if (idx.some((i) => i.name === 'userId_1_month_1_season_1')) {
      await MonthExclusion.collection.dropIndex('userId_1_month_1_season_1');
      console.log('🏟️ [leagues] הוסר האינדקס הישן של משתתפים חודשיים');
    }
  } catch (e) {
    console.warn('⚠️ [leagues] אינדקס משתתפים חודשיים:', e.message);
  }
  report.exclusions = (await MonthExclusion.updateMany({ privateLeagueId: none }, { $set: { privateLeagueId: main._id } })).modifiedCount;

  const done = await migrations().findOne({ key: MIGRATION_KEY });
  if (!done) {
    // כל השחקנים הקיימים (לא מנהלים ולא McCannkey) - חברים בליגה הראשית
    const players = await User.find({ role: { $nin: ['admin', 'bot'] } }, '_id').lean();
    const ops = players.map((u) => ({
      updateOne: {
        filter: { userId: u._id, privateLeagueId: main._id },
        update: { $setOnInsert: { role: 'player', active: true, joinedAt: new Date() } },
        upsert: true
      }
    }));
    report.memberships = ops.length ? (await Membership.bulkWrite(ops)).upsertedCount : 0;
    // מה שקרה עד היום - קרה בליגה הראשית
    report.notifications = (await InAppNotification.updateMany({ privateLeagueId: none }, { $set: { privateLeagueId: main._id } })).modifiedCount;
    report.audit = (await AuditLog.updateMany({ privateLeagueId: none }, { $set: { privateLeagueId: main._id } })).modifiedCount;
    report.activity = (await ActivityLog.updateMany({ privateLeagueId: none }, { $set: { privateLeagueId: main._id } })).modifiedCount;
    await migrations().insertOne({ key: MIGRATION_KEY, doneAt: new Date(), report });
    console.log('🏟️ [leagues] הסבה ראשונה הושלמה:', JSON.stringify(report));
  } else if (report.weeks || report.exclusions) {
    console.log('🏟️ [leagues] שויכו לליגה הראשית:', JSON.stringify(report));
  }
  return report;
};

// לבדיקה במסך המערכת: האם ההסבה שלמה
const leagueHealth = async () => {
  const PrivateLeague = require('../models/PrivateLeague');
  const Membership = require('../models/Membership');
  const Week = require('../models/Week');
  const MonthExclusion = require('../models/MonthExclusion');
  const User = require('../models/User');
  const none = { $in: [null] };
  const [leagues, memberships, players, weeksWithout, exclusionsWithout, done] = await Promise.all([
    PrivateLeague.countDocuments(),
    Membership.countDocuments({ active: true }),
    User.countDocuments({ role: { $nin: ['admin', 'bot'] } }),
    Week.countDocuments({ privateLeagueId: none }),
    MonthExclusion.countDocuments({ privateLeagueId: none }),
    migrations().findOne({ key: MIGRATION_KEY })
  ]);
  return { leagues, memberships, players, weeksWithout, exclusionsWithout, migratedAt: done ? done.doneAt : null };
};

module.exports = { runLeagueMigration, ensureMainLeague, mainLeagueId, leagueHealth, MAIN_NAME };
