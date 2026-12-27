// רשת ביטחון אחרונה על כל תשובה: גם אם נתיב מחזיר בטעות רשומה שלמה של
// משתמש, הסיסמה, גרסת הטוקן ומפתחות המכשירים לא יוצאים מהשרת. זה קרה:
// $lookup בטבלה הכללית החזיר את כל הרשומה, כי aggregate לא מכבד select: false.
const NEVER = new Set(['passwordPlain', 'tokenVersion', 'subscriptions', 'goneEndpoints', 'p256dh']);
const HASH = /^\$2[aby]\$\d\d\$/;
const replacer = (key, value) => (NEVER.has(key) || (typeof value === 'string' && HASH.test(value)) ? undefined : value);

// שגיאה פנימית: הפרטים (שמות אוספים, שדות) נשארים בלוג, והמשתמש מקבל
// הודעה כללית. הודעות שכתבנו בעברית עוברות כמו שהן, ומנהל רואה הכל
const HEBREW = /[\u0590-\u05FF]/;
function hideInternals(req, res, next) {
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 500 && req.authUser?.role !== 'admin' && body && typeof body === 'object') {
      const text = body.message || body.error;
      if (typeof text === 'string' && !HEBREW.test(text)) {
        console.error(`❌ [500] ${req.method} ${req.path}: ${text.slice(0, 300)}`);
        return json({ message: 'שגיאה פנימית' });
      }
    }
    return json(body);
  };
  return next();
}

const notFound = (req, res) => res.status(404).json({ message: 'לא נמצא' });
// eslint-disable-next-line no-unused-vars
const onError = (err, req, res, next) => {
  if (res.headersSent) return res.end();
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(`❌ [500] ${req.method} ${req.path}:`, err.message);
  return res.status(status).json({ message: status === 413 ? 'הבקשה גדולה מדי' : status < 500 ? 'בקשה לא תקינה' : 'שגיאה פנימית' });
};

module.exports = { replacer, hideInternals, notFound, onError };
