// הגנות שחלות על כל בקשה, לפני הנתיבים.

// הכתובת האמיתית של המבקש. את CF-Connecting-IP כותב Cloudflare, שעומד לפני
// Render, והוא דוחה בקשה שמנסה לשלוח אותה בעצמה. X-Forwarded-For לעומת זאת
// מתחיל במה שהלקוח שלח, ולכן קודם אפשר היה להמציא כתובת חדשה לכל ניסיון
// ולעקוף את הגבלת הכניסה. בלי Cloudflare (פיתוח) - הכתובת של החיבור עצמו.
const clientIp = (req) => String(req.headers['cf-connecting-ip'] || '').trim() || req.socket?.remoteAddress || '';

// מפתח שמתחיל ב-$ הוא אופרטור של מונגו: ?season[$ne]=x במקום ערך רגיל היה
// משנה את השאילתה. שום מסך לא שולח כאלה, ולכן הבקשה כולה נדחית
const BAD_KEY = (k) => k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype';
function hasOperator(value, depth = 0) {
  if (!value || typeof value !== 'object') return false;
  if (depth > 20) return true;
  if (Array.isArray(value)) return value.some((v) => hasOperator(v, depth + 1));
  return Object.keys(value).some((k) => BAD_KEY(k) || hasOperator(value[k], depth + 1));
}
function blockOperators(req, res, next) {
  if (hasOperator(req.query) || hasOperator(req.body)) return res.status(400).json({ message: 'בקשה לא תקינה' });
  return next();
}

// השרת מחזיר נתונים ותמונות, אף פעם לא דף: שום דבר ממנו לא אמור לרוץ בדפדפן
function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox"
  });
  return next();
}

// גוף גדול (תמונות) - רק למי שמחובר. זר מוגבל ל-100KB
const bodyParser = (express) => {
  const big = express.json({ limit: '10mb' });
  const small = express.json({ limit: '100kb' });
  return (req, res, next) => (req.authUser ? big : small)(req, res, next);
};

module.exports = { clientIp, hasOperator, blockOperators, securityHeaders, bodyParser };
