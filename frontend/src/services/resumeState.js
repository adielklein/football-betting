// המשך מאיפה שעצרתי.
//
// באייפון, אפליקציה שהותקנה ממסך הבית היא דף של ספארי, ו-iOS משחרר אותה
// מהזיכרון כמעט מיד כשיוצאים ממנה. בחזרה היא נפתחת מאפס בכתובת ההתחלה -
// לשונית ברירת המחדל, ראש הדף. כאן נשמרים במכשיר המסך האחרון ומיקום
// הגלילה, ופתיחה תוך זמן קצר חוזרת בדיוק לשם, כאילו האפליקציה לא נסגרה.
//
// localStorage ולא sessionStorage: כשהאפליקציה נסגרת הסשן נגמר, וזה בדיוק
// המקרה שצריך לשרוד. התוקף הקצר מבטיח שמי שחוזר אחרי שעות נוחת במסך הפתיחה
// הרגיל שלו, כמו תמיד.

const KEY = 'resume_v1';
export const RESUME_TTL_MS = 30 * 60 * 1000;

const read = (storage) => {
  try { return JSON.parse(storage.getItem(KEY) || 'null'); } catch (e) { return null; }
};
const store = () => { try { return window.localStorage; } catch (e) { return null; } };

// המצב השמור, רק אם הוא של המשתמש הזה ועדיין בתוקף
export const readResume = (uid, { storage = store(), now = Date.now() } = {}) => {
  if (!storage || !uid) return null;
  const s = read(storage);
  if (!s || String(s.uid) !== String(uid) || typeof s.at !== 'number' || now - s.at > RESUME_TTL_MS) return null;
  return s;
};

export const saveResume = (uid, patch, { storage = store(), now = Date.now() } = {}) => {
  if (!storage || !uid) return;
  const prev = readResume(uid, { storage, now }) || {};
  const next = { ...prev, ...patch, uid: String(uid), at: now };
  try { storage.setItem(KEY, JSON.stringify(next)); } catch (e) { /* אחסון מלא או חסום */ }
};

export const clearResume = ({ storage = store() } = {}) => {
  try { if (storage) storage.removeItem(KEY); } catch (e) { /* כלום */ }
};

// פתיחה בלי כתובת מסך (‎#/‎ או בלי hash) = פתיחה רגילה מהאייקון. קישור
// מהתראה מגיע עם כתובת משלו, ואותו לא דורסים
export const isBareLaunch = (hash) => !hash || hash === '#' || hash === '#/';

// הכתובת שאליה צריך לחזור בפתיחה, או null
export const resumeHash = (uid, hash, opts) => {
  if (!isBareLaunch(hash)) return null;
  const s = readResume(uid, opts);
  return s && typeof s.hash === 'string' && s.hash.startsWith('#/') && !isBareLaunch(s.hash) ? s.hash : null;
};

// מזהה המשתמש השמור במכשיר (לפני ש-React עלה)
export const storedUserId = () => {
  try {
    const u = JSON.parse(localStorage.getItem('football_betting_user') || 'null');
    return u ? (u._id || u.id || null) : null;
  } catch (e) { return null; }
};
