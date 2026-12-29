// "הגיע למכשיר": ה-service worker מדווח כשהתראה התקבלה בטלפון
// (/notifications/received). עד עכשיו ידענו רק ששירות הדחיפה (גוגל/אפל)
// קיבל אותה - וזה לא אומר שהיא הגיעה. כאן נרשם:
//   - על המכשיר: lastDeliveredAt (מסך הניהול, "הגיע לאחרונה")
//   - על המשתמש: pushSettings.lastDeliveredAt (בדיקה אחרי "🔔 בדיקה")
//   - על ההודעה במעקב (nid): delivered
const ID = /^[a-f0-9]{24}$/i;

// כמה זמן עבר מהשליחה עד שהטלפון הציג (שעון השרת בשני הקצוות). מועד השליחה
// נמצא בכתובת הדיווח עצמה, ולכן גם service worker ישן מחזיר אותו
const delayOf = (sentAt, now) => {
  const ms = now.getTime() - Number(sentAt);
  return Number(sentAt) > 0 && ms >= 0 && ms <= 25 * 3600e3 ? ms : null;
};
const delayText = (ms) => (ms < 90e3 ? `${Math.round(ms / 1000)} שניות` : `${Math.round(ms / 60e3)} דקות`);

async function recordDelivery({ endpoint, nid, sentAt } = {}, { User = require('../models/User'), SentPush = require('../models/SentPush'), now = new Date() } = {}) {
  const ep = typeof endpoint === 'string' ? endpoint : '';
  if (!/^https:\/\//.test(ep) || ep.length > 1000) return false;
  const users = User.collection;
  const delayMs = delayOf(sentAt, now);
  // מערך המכשירים הוא Mixed - עדכון ישיר במונגו, עם $ למכשיר שנמצא
  let r = await users.findOneAndUpdate(
    { 'pushSettings.subscriptions.endpoint': ep },
    { $set: { 'pushSettings.subscriptions.$.lastDeliveredAt': now, 'pushSettings.lastDeliveredAt': now } },
    { projection: { _id: 1, name: 1 } }
  );
  let doc = r && (r.value !== undefined ? r.value : r);
  if (!doc || !doc._id) {
    // המבנה הישן: מנוי יחיד
    r = await users.findOneAndUpdate(
      { 'pushSettings.subscription.endpoint': ep },
      { $set: { 'pushSettings.subscription.lastDeliveredAt': now, 'pushSettings.lastDeliveredAt': now } },
      { projection: { _id: 1 } }
    );
    doc = r && (r.value !== undefined ? r.value : r);
  }
  if (!doc || !doc._id) return false;
  if (delayMs != null) console.log(`${delayMs > 60e3 ? '🐢' : '📲'} [DELIVERY] ${doc.name || '?'} · ${ep.replace(/^https:\/\//, '').split('/')[0]} · הוצגה אחרי ${delayText(delayMs)}`);
  if (nid && ID.test(String(nid))) {
    await SentPush.updateOne({ _id: nid }, { $addToSet: { delivered: doc._id } }).catch(() => {});
  }
  return true;
}

module.exports = { recordDelivery, delayOf, delayText };
