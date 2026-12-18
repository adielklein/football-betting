// בקשות לרובוגול שממשיכות גם כשהמנהל יצא מהאפליקציה. בטלפון, מעבר לאפליקציה
// אחרת מנתק את החיבור (או מקפיא את הדף), ועד עכשיו השרת ראה בזה "עצירה"
// וזרק את התשובה. עכשיו לכל בקשה יש מזהה (rid) מהלקוח: ניתוק לא עוצר אותה,
// התשובה נשמרת כאן, והאפליקציה אוספת אותה כשחוזרים (GET /agent/jobs/:rid).
// רק כפתור העצירה (POST /agent/jobs/:rid/cancel) עוצר באמת.
// בזיכרון בלבד: אחרי הפעלה מחדש של השרת הבקשה אבדה, והאפליקציה אומרת את זה.
const TTL_MS = 30 * 60 * 1000;
const MAX_JOBS = 200;
const jobs = new Map();

const validRid = (rid) => typeof rid === 'string' && /^[A-Za-z0-9_-]{8,48}$/.test(rid);

function sweep(now = Date.now()) {
  for (const [rid, j] of jobs) if (now - j.at > TTL_MS) jobs.delete(rid);
  while (jobs.size > MAX_JOBS) jobs.delete(jobs.keys().next().value);
}

function start(rid, userId) {
  if (!validRid(rid)) return null;
  sweep();
  const job = { rid, userId: String(userId), status: 'running', steps: [], payload: null, error: null, cancelled: false, at: Date.now() };
  jobs.set(rid, job);
  return job;
}

// רק של אותו משתמש
const get = (rid, userId) => {
  const j = validRid(rid) ? jobs.get(rid) : null;
  return j && j.userId === String(userId) ? j : null;
};

function cancel(rid, userId) {
  const j = get(rid, userId);
  if (!j) return false;
  j.cancelled = true;
  if (j.status === 'running') j.status = 'cancelled';
  return true;
}

// מה שהאפליקציה מקבלת כשהיא שואלת
// בקשה שרצה יותר מ-3 דקות כבר לא תסתיים (הבקשה עצמה מוגבלת בזמן הרבה פחות)
const STUCK_MS = 3 * 60 * 1000;
const view = (j, now = Date.now()) => (j.status === 'running' && now - j.at > STUCK_MS
  ? { status: 'error', steps: [], message: 'לא הגיעה תשובה, נסה שוב' }
  : {
  status: j.status,
  steps: j.steps.map((s) => ({ type: s.type, text: s.text })),
  ...(j.status === 'done' ? { reply: j.payload } : {}),
  ...(j.status === 'error' ? { message: j.error } : {})
  });

const reset = () => jobs.clear(); // tests

module.exports = { start, get, cancel, view, sweep, validRid, reset, TTL_MS };
