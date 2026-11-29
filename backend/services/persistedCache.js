// נתונים ששולפים מ-365 (חלון "נתונים" של משחק) נשמרים גם במסד, ולא רק
// בזיכרון השרת: השרת נרדם ומתאתחל כשאין שימוש, וזיכרון מתאפס איתו - ואז
// כל פתיחה של החלון חיכתה שוב לסבב של עשר-עשרים בקשות ל-365.
//
// מה זה עושה:
// - זיכרון קודם, אחר כך המסד, ורק אם אין כלום - שולפים מ-365 ושומרים בשניהם.
// - נתון ישן (לפי isFresh) מוגש מיד, והרענון קורה ברקע. הצופה לא מחכה.
// - כמה צופים שפותחים את אותו משחק בבת אחת חולקים שליפה אחת.
//
// ב-produce מחזירים { value, save }. save=false (למשל חלון שחסר בו חלק בגלל
// תקלה ב-365) - מוגש בלי לשמור, והצופה הבא ינסה שוב.
const mongoose = require('mongoose');

// כמה זמן רשומה נשארת במסד אחרי השמירה האחרונה. משחק שנגמר לא מתעדכן
// יותר, ולכן נמחק 30 יום אחרי שנגמר; משחק עתידי מתרענן ונשמר מחדש
const KEEP_MS = 30 * 24 * 3600 * 1000;

let Model = null;
const model = () => {
  if (Model) return Model;
  Model = mongoose.models.ApiCache || mongoose.model('ApiCache', new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    // JSON כמחרוזת: מפתחות כמו שמות קבוצות או מזהים יכולים להכיל נקודות,
    // ש-Mongo לא מקבל כשמות שדות
    json: { type: String, required: true },
    savedAt: { type: Date, required: true },
    // נמחק לבד (אינדקס TTL של Mongo) כשמגיע הזמן - כדי שהמסד לא יתמלא
    // בנתונים של משחקים ישנים. מי שיפתח שוב משחק כזה פשוט יחכה לשליפה
    expireAt: { type: Date, index: { expireAfterSeconds: 0 } }
  }));
  return Model;
};

// מסד אמיתי - כשמחוברים. בבדיקות ובלי חיבור: בלי שמירה, רק זיכרון
const mongoStore = {
  async load(key) {
    if (mongoose.connection.readyState !== 1) return null;
    try {
      const d = await model().findOne({ key }).lean();
      return d ? { value: JSON.parse(d.json), savedAt: new Date(d.savedAt).getTime() } : null;
    } catch (err) {
      console.warn(`⚠️ [cache] קריאה מהמסד נכשלה (${key}):`, err.message);
      return null;
    }
  },
  async save(key, value, savedAt) {
    if (mongoose.connection.readyState !== 1) return;
    try {
      await model().updateOne({ key }, { $set: { json: JSON.stringify(value), savedAt: new Date(savedAt), expireAt: new Date(savedAt + KEEP_MS) } }, { upsert: true });
    } catch (err) {
      console.warn(`⚠️ [cache] שמירה במסד נכשלה (${key}):`, err.message);
    }
  }
};

const createPersistedCache = ({ store = mongoStore, now = () => Date.now() } = {}) => {
  const mem = new Map();
  const inflight = new Map();

  const once = (key, fn) => {
    if (inflight.has(key)) return inflight.get(key);
    const p = Promise.resolve().then(fn).finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  };

  return async function get(key, { refresh = false, isFresh }, produce) {
    const run = async () => {
      const { value, save } = await produce();
      if (value && save) {
        const savedAt = now();
        mem.set(key, { value, savedAt });
        await store.save(key, value, savedAt);
      }
      return value;
    };

    if (!refresh) {
      let entry = mem.get(key);
      if (!entry) {
        entry = await store.load(key);
        if (entry) mem.set(key, entry);
      }
      if (entry) {
        if (!isFresh(entry.value, now() - entry.savedAt)) {
          // ישן: מגישים את מה שיש, ומרעננים ברקע
          once(key, run).catch((err) => console.warn(`⚠️ [cache] רענון ברקע נכשל (${key}):`, err.message));
        }
        return entry.value;
      }
    }
    return once(key, run);
  };
};

// רשומות שנשמרו לפני שהיה תאריך מחיקה - מקבלות אחד (30 יום מהשמירה).
// בלי זה משחקים שנגמרו לפני השינוי היו נשארים במסד לתמיד. רץ פעם אחת
// בעליית השרת, ומדלג על מה שכבר מסודר
const backfillExpiry = async () => {
  if (mongoose.connection.readyState !== 1) return;
  try {
    const r = await model().updateMany(
      { expireAt: { $exists: false } },
      [{ $set: { expireAt: { $add: ['$savedAt', KEEP_MS] } } }]
    );
    if (r.modifiedCount) console.log(`🧹 [cache] ${r.modifiedCount} רשומות 365 ישנות קיבלו תאריך מחיקה`);
  } catch (err) {
    console.warn('⚠️ [cache] השלמת תאריכי מחיקה נכשלה:', err.message);
  }
};

module.exports = { createPersistedCache, backfillExpiry, KEEP_MS };
