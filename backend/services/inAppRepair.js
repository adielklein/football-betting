const InAppNotification = require('../models/InAppNotification');

// עד התיקון, "שליחה למשתמשים נבחרים" שמרה את ההודעה בתוך האפליקציה בלי
// רשימת נמענים, וכל מי שפתח את האפליקציה ראה אותה. ההתראה האישית היחידה
// שנשלחה כך (לפי הלוג: 7.12 ב-15:01:29 UTC, לשני משתמשים) מקבלת את
// הנמענים שלה. רץ בכל עלייה ולא עושה כלום אחרי הפעם הראשונה.
const KNOWN = [
  {
    from: new Date('2026-12-07T15:01:28Z'),
    to: new Date('2026-12-07T15:01:31Z'),
    recipients: ['68c32f1c66402579019aa8eb', '68c32eb466402579019aa8d7']
  }
];

async function repairPersonalNotifications() {
  let fixed = 0;
  for (const k of KNOWN) {
    const r = await InAppNotification.updateMany(
      { createdAt: { $gte: k.from, $lte: k.to }, recipients: { $exists: false } },
      { $set: { recipients: k.recipients } }
    );
    fixed += r.modifiedCount || 0;
  }
  if (fixed) console.log(`🔧 [in-app] ${fixed} התראות אישיות הוגבלו לנמענים שלהן`);
  return fixed;
}

module.exports = { repairPersonalNotifications, KNOWN };
