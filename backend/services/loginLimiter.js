// הגבלת ניסיונות כניסה כושלים.
//
// בלי הגבלה אפשר לנחש סיסמאות בלי סוף - וסיסמאות כאן קצרות (מינימום 4
// תווים). אחרי MAX_FAILURES כישלונות לאותו שם משתמש מאותה כתובת, ננעל
// לחלון של WINDOW_MS. כניסה מוצלחת מאפסת. בזיכרון: מתאפס בהפעלה מחדש,
// וזה בסדר - המטרה היא לעצור ניחוש רציף, לא לנהל היסטוריה.
//
// ובנוסף שתי תקרות רחבות יותר, למי שמחליף כתובות או שמות:
//   MAX_PER_USER - כישלונות לאותו שם מכל הכתובות יחד
//   MAX_PER_IP   - כישלונות מאותה כתובת על כל השמות יחד (גבוה מספיק
//                  לכמה חברים שטועים על אותו אינטרנט)
// מי שכבר מחובר לא מושפע: הטוקן שלו ממשיך לעבוד.

const MAX_FAILURES = 8;
const WINDOW_MS = 15 * 60 * 1000;

const MAX_PER_USER = 40;
const MAX_PER_IP = 40;
const MAX_PER_DAY = 150; // לשם אחד ביממה, נגד ניחוש איטי של סיסמה קצרה
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_KEYS = 20000; // שניסיונות בשמות אקראיים לא ימלאו את הזיכרון

const attempts = new Map(); // key -> { count, first }

const low = (u) => String(u || '').toLowerCase();
const keyOf = (ip, username) => `${ip || '?'}|${low(username)}`;
// __register__ הוא לא שם משתמש אלא מונה הרשמות, ולכן לא נספר לכולם יחד
const limitsOf = (ip, username) => [
  [keyOf(ip, username), MAX_FAILURES],
  ...(low(username) === '__register__' ? [] : [[`user|${low(username)}`, MAX_PER_USER], [`day|${low(username)}`, MAX_PER_DAY], [`ip|${ip || '?'}`, MAX_PER_IP]])
];

const windowOf = (key) => (key.startsWith('day|') ? DAY_MS : WINDOW_MS);
const live = (key, now) => {
  const a = attempts.get(key);
  if (a && now - a.first > windowOf(key)) {
    attempts.delete(key);
    return null;
  }
  return a || null;
};

// כמה מילישניות נשארו לנעילה, או 0 אם מותר לנסות
const blockedFor = (ip, username, now = Date.now()) => {
  return Math.max(...limitsOf(ip, username).map(([key, max]) => {
    const a = live(key, now);
    return a && a.count >= max ? a.first + windowOf(key) - now : 0;
  }));
};

const fail = (ip, username, now = Date.now()) => {
  if (attempts.size > MAX_KEYS) for (const key of [...attempts.keys()]) live(key, now);
  if (attempts.size > MAX_KEYS) attempts.clear();
  for (const [key] of limitsOf(ip, username)) {
    const a = live(key, now) || { count: 0, first: now };
    a.count++;
    attempts.set(key, a);
  }
};

const succeed = (ip, username) => attempts.delete(keyOf(ip, username));

// לבדיקות בלבד
const reset = () => attempts.clear();

module.exports = { blockedFor, fail, succeed, reset, MAX_FAILURES, MAX_PER_USER, MAX_PER_IP, MAX_PER_DAY, WINDOW_MS };
