// מעקב אחרי הודעות שמנהלים שולחים (models/SentPush.js): לכמה הגיעה וכמה
// לחצו. כל נמען מקבל בהתראה את מזהה ההודעה, את המזהה שלו וחתימה עליהם.
// בלחיצה, ה-service worker שולח אותם לשרת (/api/notifications/click),
// והחתימה מבטיחה שאי אפשר לרשום לחיצה בשם מישהו אחר.
//
// אותה חתימה משמשת גם לכפתור "לשלוח להם תזכורת" שבהתראה למנהל
// (services/managerAlert.js), כי ה-service worker לא מחזיק את פרטי הכניסה.
const crypto = require('crypto');

const secret = () => process.env.VAPID_PRIVATE_KEY || process.env.PUSH_TRACK_SECRET || 'dev-secret';
const sign = (...parts) => crypto.createHmac('sha256', secret()).update(parts.map(String).join('|')).digest('hex').slice(0, 32);
const verify = (sig, ...parts) => {
  const want = sign(...parts);
  return typeof sig === 'string' && sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
};

// הכתובת הציבורית של השרת (Render מזריק אותה). בלי - אין מעקב לחיצות
// (בפיתוח מקומי), ההתראה עצמה לא נפגעת
const publicApi = () => (process.env.RENDER_EXTERNAL_URL ? `${process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '')}/api` : null);

// ה-payload לנמען מסוים: אם ההודעה במעקב (data.nid) - מוסיפים את פרטי הלחיצה
const trackedFor = (payload, userId) => {
  const nid = payload?.data?.nid;
  const api = publicApi();
  if (!nid || !api || !userId) return payload;
  const uid = String(userId);
  return { ...payload, data: { ...payload.data, uid, ct: sign('click', nid, uid), clickUrl: `${api}/notifications/click` } };
};

// רישום הודעה לפני השליחה. מחזיר את המזהה שנכנס ל-data.nid
const startSent = async ({ kind, title, body, privateLeagueId = null, weekId, sentBy }) => {
  try {
    const SentPush = require('../models/SentPush');
    let sentByName = '';
    if (sentBy) sentByName = (await require('../models/User').findById(sentBy, 'name').lean())?.name || '';
    const doc = await SentPush.create({ kind, title, body, privateLeagueId: privateLeagueId || null, weekId, sentBy, sentByName, receipts: true });
    return String(doc._id);
  } catch (e) {
    console.warn('⚠️ [track] רישום הודעה נכשל:', e.message);
    return null;
  }
};

// אחרי השליחה: למי הגיעה ולכמה מכשירים
const finishSent = async (nid, results) => {
  if (!nid) return;
  const list = (Array.isArray(results) ? results : [results]).filter(Boolean);
  const reached = list.flatMap((r) => r.reachedIds || []);
  const devices = list.reduce((n, r) => n + (r.sent || 0), 0);
  try {
    await require('../models/SentPush').updateOne({ _id: nid }, { $addToSet: { reached: { $each: reached } }, $inc: { devices } });
  } catch (e) {
    console.warn('⚠️ [track] עדכון הודעה נכשל:', e.message);
  }
};

// לחיצה: נרשמת פעם אחת לכל נמען
const recordClick = async ({ nid, uid, ct }) => {
  if (!/^[a-f0-9]{24}$/i.test(String(nid || '')) || !/^[a-f0-9]{24}$/i.test(String(uid || ''))) return false;
  if (!verify(ct, 'click', nid, uid)) return false;
  const r = await require('../models/SentPush').updateOne(
    { _id: nid, 'clicks.userId': { $ne: uid } },
    { $push: { clicks: { userId: uid, at: new Date() } } }
  );
  return r.modifiedCount > 0;
};

module.exports = { sign, verify, publicApi, trackedFor, startSent, finishSent, recordClick };
