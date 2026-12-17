// "הגיע למכשיר": ה-service worker מדווח כשהתראה התקבלה בטלפון
// (/notifications/received). עד עכשיו ידענו רק ששירות הדחיפה (גוגל/אפל)
// קיבל אותה - וזה לא אומר שהיא הגיעה. כאן נרשם:
//   - על המכשיר: lastDeliveredAt (מסך הניהול, "הגיע לאחרונה")
//   - על המשתמש: pushSettings.lastDeliveredAt (בדיקה אחרי "🔔 בדיקה")
//   - על ההודעה במעקב (nid): delivered
const ID = /^[a-f0-9]{24}$/i;

async function recordDelivery({ endpoint, nid } = {}, { User = require('../models/User'), SentPush = require('../models/SentPush'), now = new Date() } = {}) {
  const ep = typeof endpoint === 'string' ? endpoint : '';
  if (!/^https:\/\//.test(ep) || ep.length > 1000) return false;
  const users = User.collection;
  // מערך המכשירים הוא Mixed - עדכון ישיר במונגו, עם $ למכשיר שנמצא
  let r = await users.findOneAndUpdate(
    { 'pushSettings.subscriptions.endpoint': ep },
    { $set: { 'pushSettings.subscriptions.$.lastDeliveredAt': now, 'pushSettings.lastDeliveredAt': now } },
    { projection: { _id: 1 } }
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
  if (nid && ID.test(String(nid))) {
    await SentPush.updateOne({ _id: nid }, { $addToSet: { delivered: doc._id } }).catch(() => {});
  }
  return true;
}

module.exports = { recordDelivery };
