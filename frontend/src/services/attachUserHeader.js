// כל קריאה ל-API נושאת את טוקן ההתחברות, והשרת מזהה את המשתמש רק לפיו.
//
// עד עכשיו נשלח כאן מזהה המשתמש (X-User-Id), והשרת סמך עליו - כך שכל מי
// שידע מזהה של אדמין (ורשימת המשתמשים פתוחה) יכול היה לפעול בשמו. טוקן
// נוצר רק בכניסה עם סיסמה ואי אפשר לזייף אותו.
//
// האפליקציה לא מרכזת את כל הקריאות ב-api.js - חלק מהמסכים קוראים ל-fetch
// ישירות - ולכן העטיפה יושבת במקום גלובלי אחד.

import { getToken, setToken, signalExpired } from './authSession';
import { reportOffline, reportOnline } from './connectivity';
import { getRequestLeague } from './leagueStore';
import { tryWarm } from './warmStart';
import { reportError } from './errorReport';

const originalFetch = window.fetch.bind(window);

// צפייה כמשתמש: השרת חוסם כל שינוי (X-View-Only). מציגים הודעה רק כשזה בא
// מלחיצה של המנהל, לא מבקשות רקע שהמסך שולח לבד
let lastGesture = 0;
let lastNotice = 0;
if (typeof document !== 'undefined') {
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { lastGesture = Date.now(); }, true));
}
const viewOnlyNotice = () => {
  const now = Date.now();
  if (now - lastGesture > 3000 || now - lastNotice < 2500) return;
  lastNotice = now;
  import('./toast').then(({ toast }) => toast.info('👁 מצב צפייה - אי אפשר לשנות כלום')).catch(() => {});
};

const isApiRequest = (url) => typeof url === 'string' && url.includes('/api/');
const isLogin = (url) => url.includes('/api/auth/login');

window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url;
  if (!isApiRequest(url)) return originalFetch(input, init);

  const token = getToken();
  const league = getRequestLeague();
  let request = init;
  let skipLeague = false;
  if (token || league) {
    const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined));
    if (token) headers.set('Authorization', `Bearer ${token}`);
    // הליגה הפרטית הנוכחית - השרת מסנן לפיה (ובודק שאני חבר בה). קריאה
    // שביקשה במפורש X-League ריק - בלי ליגה (מסך הניהול: "כל המשתמשים")
    if (headers.has('X-League') && !headers.get('X-League')) { headers.delete('X-League'); skipLeague = true; } else if (league) headers.set('X-League', league);
    request = { ...init, headers };
  }
  // הליגה גם בכתובת של קריאות GET: התשובות נשמרות במטמון לפי כתובת (לשימוש
  // בלי קליטה), ובלי זה תשובה של ליגה אחת הייתה מוגשת בליגה אחרת
  const method = String(request.method || (typeof input !== 'string' ? input.method : '') || 'GET').toUpperCase();
  if (league && !skipLeague && method === 'GET' && typeof input === 'string') {
    input = input + (input.includes('?') ? '&' : '?') + 'lg=' + encodeURIComponent(league);
  }

  // פתיחה חמה: בשניות הראשונות אחרי פתיחה - הנתונים האחרונים מיד, והבקשה
  // האמיתית ברקע (services/warmStart.js)
  if (typeof input === 'string') {
    const warm = await tryWarm(input, { ...request, method }, () => send(input, request, url, method));
    if (warm) return warm;
  }

  return send(input, request, url, method);
};

const send = async (input, request, url, method = 'GET') => {
  let response;
  try {
    response = await originalFetch(input, request);
  } catch (err) {
    // אין רשת בכלל (ואין גם תשובה שמורה)
    if (err && err.name !== 'AbortError') reportOffline();
    throw err;
  }
  // תשובה מהקאש של ה-Service Worker = אין חיבור, אבל יש נתונים אחרונים
  if (response.headers.get('X-From-Cache')) reportOffline();
  else reportOnline();

  // טוקן שהתחדש (או טוקן חדש אחרי החלפת סיסמה) מגיע בכותרת
  const renewed = response.headers.get('X-Auth-Token');
  if (renewed) setToken(renewed);

  // השרת דחה את ההזדהות - חזרה למסך הכניסה. לא בכניסה עצמה, שם 401 פירושו
  // סיסמה שגויה
  if (response.status === 403 && response.headers.get('X-View-Only')) viewOnlyNotice();

  // 🐞 שגיאת שרת: 500 בכל בקשה, ובפעולות שמירה גם 504 (נתקע). 502/503 הם
  // דיפלוי או שרת שמתעורר - חולפים מעצמם ולא תקלה
  const st = response.status;
  if ((st === 500 || (st === 504 && method !== 'GET')) && !url.includes('/logs/client')) {
    const path = url.replace(/^.*\/api/, '/api').split('?')[0];
    reportError({ kind: 'api', screen: 'api', message: `${method} ${path} → ${st}` });
  }

  const authStatus = response.headers.get('X-Auth-Status');
  if (response.status === 401 && authStatus && !isLogin(url)) {
    signalExpired(authStatus);
  }

  return response;
};
