// מכשיר של שחקן התנתק מההתראות (שירות הדחיפה ענה 404/410 על המכשיר
// האחרון שלו), ומעכשיו שום התראה לא מגיעה אליו עד שיפתח את האפליקציה.
// המנהלים הראשיים מקבלים על זה התראה, כדי שיוכלו להגיד לו - פעם ב-12 שעות
// לכל שחקן לכל היותר. על מנהלים לא מתריעים (ואין לולאה: ההתראה הזו הולכת
// למנהלים, ומכשיר מת של מנהל לא מוליד התראה נוספת).
const THROTTLE_MS = 12 * 3600 * 1000;
const lastAlert = new Map();

async function alertAdmins(user, { send, now = Date.now() } = {}) {
  if (!user || user.role === 'admin' || user.role === 'bot') return false;
  const id = String(user._id);
  if (lastAlert.has(id) && now - lastAlert.get(id) < THROTTLE_MS) return false;
  lastAlert.set(id, now);

  const User = require('../models/User');
  const admins = await User.find({ role: 'admin' }, '_id').lean();
  if (!admins.length) return false;
  const times = user.pushSettings?.lostCount || 1;
  const title = `📵 ${user.name} לא מקבל התראות`;
  const body = `המכשיר שלו התנתק${times > 1 ? ` (פעם ${times})` : ''}. כדאי להגיד לו לפתוח את האפליקציה - היא תחבר אותו מחדש.`;
  const sendTo = send || require('./pushNotifications').sendNotificationToUsers;
  await sendTo(admins.map((a) => a._id), title, body, { type: 'push_lost', url: '/#/admin/system/push?tab=stats', tag: `push-lost-${id}` });
  console.log(`📵 [PUSH] התראה למנהלים: ${user.name} התנתק`);
  return true;
}

const resetAlerts = () => lastAlert.clear(); // tests

module.exports = { alertAdmins, resetAlerts, THROTTLE_MS };
