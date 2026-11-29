const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const InAppNotification = require('../models/InAppNotification');
const { sendNotificationToUsers } = require('./pushNotifications');

// ID של האדמין הראשי שמקבל התראות
const PRIMARY_ADMIN_USERNAME = 'adielklein';

/**
 * תיעוד פעולת אדמין + שליחת התראה לאדמין הראשי אם מישהו אחר ביצע
 */
// פעולות שגם מנהל זוטר מקפיץ עליהן התראה למנהל הראשי
const SENSITIVE = new Set(['מחיקת שבוע', 'מחיקת משחק', 'הוצאת חבר מליגה', 'מחיקת ליגה']);

async function logAdminAction(adminId, action, details, metadata = {}) {
  try {
    // מצא את האדמין שביצע את הפעולה
    const admin = await User.findById(adminId);
    if (!admin) {
      console.log('⚠️ Audit: admin not found:', adminId);
      return;
    }

    // שמור לוג. privateLeagueId: באיזו ליגה פרטית הפעולה (גם פעולות של מנהל
    // זוטר נרשמות כאן - רק המנהל הראשי רואה את היומן)
    const { privateLeagueId: givenLeague = null, sensitive: givenSensitive = false, ...rest } = metadata || {};
    // הליגה של הפעולה: אם לא נמסרה - לפי השבוע או המשחק שבפרטים
    let privateLeagueId = givenLeague;
    try {
      if (!privateLeagueId && (rest.weekId || rest.matchId)) {
        const Week = require('../models/Week');
        let weekId = rest.weekId;
        if (!weekId && rest.matchId) weekId = (await require('../models/Match').findById(rest.matchId, 'weekId').lean())?.weekId;
        if (weekId) privateLeagueId = (await Week.findById(weekId, 'privateLeagueId').lean())?.privateLeagueId || null;
      }
    } catch (e) { /* בלי ליגה */ }
    const sensitive = givenSensitive || SENSITIVE.has(action);
    const log = await AuditLog.create({
      adminId,
      adminName: admin.name,
      action,
      details,
      metadata: rest,
      privateLeagueId
    });

    console.log(`📋 Audit: ${admin.name} → ${action} | ${details}`);

    // אם זה לא האדמין הראשי - שלח התראה. מנהל זוטר (שאינו מנהל מערכת) -
    // רק על פעולות רגישות, אחרת כל הוספת משחק הייתה מקפיצה התראה
    const isLeagueManager = admin.role !== 'admin';
    if (admin.username !== PRIMARY_ADMIN_USERNAME && (!isLeagueManager || sensitive)) {
      try {
        const primaryAdmin = await User.findOne({ username: PRIMARY_ADMIN_USERNAME });
        if (primaryAdmin) {
          const title = `🔔 פעולה של ${admin.name}`;
          const body = `${action}\n${details}`;

          // נסה push notification
          await sendNotificationToUsers([primaryAdmin._id], title, body, { type: 'audit' });
          console.log(`📨 Audit push sent to ${PRIMARY_ADMIN_USERNAME}`);
        }
      } catch (notifyError) {
        console.error('Audit notification error (non-critical):', notifyError.message);
      }
    }

    return log;
  } catch (error) {
    console.error('Audit log error (non-critical):', error.message);
  }
}

module.exports = { logAdminAction };
