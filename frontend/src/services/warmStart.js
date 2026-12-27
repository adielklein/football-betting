// פתיחה חמה: הנתונים האחרונים מוצגים מיד, והעדכניים מגיעים ברקע.
//
// באייפון האפליקציה נסגרת כמעט מיד כשיוצאים ממנה (iOS משחרר מהזיכרון דפים
// שהותקנו ממסך הבית), וכל חזרה היא טעינה מאפס: כל מסך מחכה לשרת, עם ספינר.
// ה-Service Worker כבר שומר כל תשובת GET מהשרת (לעבודה בלי קליטה), אבל
// משתמש בה רק כשאין רשת.
//
// כאן, בשניות הראשונות אחרי פתיחה, בקשת GET שיש לה תשובה שמורה ועדכנית
// מספיק מקבלת אותה מיד - והבקשה האמיתית יוצאת במקביל. אם התשובה מהשרת
// שונה ממה שהוצג, נשלח אירוע והמסכים מרעננים את עצמם בשקט.
//
// גבולות, כדי שנתון ישן לא יחזור בהמשך השימוש:
// - רק בחלון קצר אחרי הפתיחה, ורק פעם אחת לכל כתובת (טעינה חוזרת של אותו
//   מסך כבר הולכת לשרת).
// - שינוי שהמשתמש עשה (POST/PATCH/... סמוך ללחיצה) סוגר את החלון: אחריו
//   מה ששמור כבר לא משקף את מה שבשרת. בקשות רקע (יומן פעילות, התראות)
//   לא סוגרות אותו.
// - תשובה שמורה ישנה מדי לא מוצגת. וגם לא בצפייה כמשתמש אחר (המטמון לפי
//   כתובת בלבד, והכתובות זהות).

import { SCORES_UPDATED } from './scoresVersion.js';

export const API_CACHE = 'gamball-api-v1';
export const WARM_WINDOW_MS = 8000;
export const WARM_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// מצב חי מתיישן תוך דקות: טבלה "חיה" מאתמול מראה משחק שנגמר כאילו הוא בדקה 60
export const LIVE_MAX_AGE_MS = 2 * 60 * 1000;
export const isLiveUrl = (url) => /\/api\/external\/live(-table)?\//.test(String(url));
export const WARM_REFRESH = 'warm-refresh';

const bootAt = Date.now();
let closed = false;
const served = new Set();

export const endWarm = () => { closed = true; };

let lastGesture = 0;
if (typeof document !== 'undefined') {
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { lastGesture = Date.now(); }, true));
}

const viewingAs = () => {
  try { return !!localStorage.getItem('view_as_return'); } catch (e) { return false; }
};

// מסכי הניהול לא נשענים על נתון שמור: שם מחליטים לפי מה שמוצג (מחיקה,
// עריכה), ואין בהם רענון שקט שיתקן אותו
const inAdmin = () => {
  try { return JSON.parse(localStorage.getItem('football_betting_user') || 'null')?.role === 'admin'; } catch (e) { return false; }
};

// האם מותר לנסות להגיש את הבקשה הזו מהמטמון
export const warmEligible = ({ url, method, cache, now = Date.now(), start = bootAt, isClosed = closed, seen = served }) => {
  if (isClosed || now - start > WARM_WINDOW_MS) return false;
  if (method !== 'GET' || cache === 'no-store' || cache === 'reload') return false;
  if (typeof url !== 'string' || !url.includes('/api/') || url.includes('/api/auth/')) return false;
  return !seen.has(url);
};

// תשובה שמורה בתוקף? לפי X-Cached-At שה-Service Worker מוסיף בשמירה
// (כותרת Date של תשובת CORS לא נגישה לדף)
export const freshEnough = (cachedAt, now = Date.now(), maxAge = WARM_MAX_AGE_MS) => {
  const t = Number(cachedAt);
  return cachedAt != null && Number.isFinite(t) && t > 0 && now - t <= maxAge;
};

// כותרות שאסור להחזיר מתשובה שמורה (כמו ב-service-worker.js)
const STRIP = ['x-auth-token', 'x-auth-status'];

let refreshTimer = null;
const announceChange = () => {
  clearTimeout(refreshTimer);
  // כמה בקשות חוזרות כמעט יחד - אירוע אחד לכולן
  // SCORES_UPDATED: כל המסכים שכבר יודעים להתרענן בשקט כשהנתונים בשרת
  // השתנו (useReturnRefresh, הכותרת, תוצאות חיות) עושים את זה גם עכשיו
  refreshTimer = setTimeout(() => {
    window.dispatchEvent(new CustomEvent(WARM_REFRESH));
    window.dispatchEvent(new CustomEvent(SCORES_UPDATED, { detail: { source: 'warm' } }));
  }, 250);
};

/**
 * מחזיר תשובה שמורה להצגה מיידית, או null (ואז הבקשה ממשיכה כרגיל).
 * fetchFresh מבצע את הבקשה האמיתית; הוא נקרא ברקע כשמוחזרת תשובה שמורה.
 */
export const tryWarm = async (url, init, fetchFresh) => {
  const method = String(init?.method || 'GET').toUpperCase();
  if (method !== 'GET') { if (Date.now() - lastGesture < 3000) endWarm(); return null; }
  if (!warmEligible({ url, method, cache: init?.cache }) || viewingAs() || inAdmin()) return null;
  if (typeof caches === 'undefined' || !navigator.serviceWorker?.controller) return null;
  served.add(url);

  let hit;
  try {
    const cache = await caches.open(API_CACHE);
    hit = await cache.match(url, { ignoreVary: true });
  } catch (e) { return null; }
  if (!hit || !hit.ok || !freshEnough(hit.headers.get('x-cached-at'), Date.now(), isLiveUrl(url) ? LIVE_MAX_AGE_MS : WARM_MAX_AGE_MS)) return null;

  let body;
  try { body = await hit.text(); } catch (e) { return null; }

  // הבקשה האמיתית, ברקע. ה-Service Worker שומר את התשובה שלה במטמון
  fetchFresh()
    .then(async (res) => {
      if (!res || !res.ok || res.headers.get('X-From-Cache')) return;
      const fresh = await res.clone().text();
      if (fresh !== body) announceChange();
    })
    .catch(() => { /* בלי רשת - נשארים עם מה שמוצג */ });

  const headers = new Headers(hit.headers);
  STRIP.forEach((h) => headers.delete(h));
  headers.delete('x-cached-at');
  headers.set('X-Warm', '1');
  return new Response(body, { status: hit.status, statusText: hit.statusText, headers });
};
