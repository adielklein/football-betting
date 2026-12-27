// תקרת בקשות, בזיכרון. המטרה: שחשבון אחד (או זר) לא יוכל להציף את המסד
// החינמי, לשלוח התראות בלי סוף או להעמיס על השרת. התקרות גבוהות בהרבה
// משימוש רגיל, גם של מי שלוחץ מהר על + ו-.
const { clientIp } = require('./requestGuard');

const buckets = new Map();
const MAX_KEYS = 20000;

const hit = (key, max, windowMs, now = Date.now()) => {
  let b = buckets.get(key);
  if (!b || now - b.at >= windowMs) {
    if (buckets.size >= MAX_KEYS) for (const [k, v] of buckets) if (now - v.at >= v.windowMs) buckets.delete(k);
    if (buckets.size >= MAX_KEYS) buckets.clear();
    b = { at: now, n: 0, windowMs };
    buckets.set(key, b);
  }
  b.n++;
  return b.n <= max;
};

const who = (req) => (req.authUser ? `u:${req.authUser._id}` : `ip:${clientIp(req)}`);
const MIN = 60 * 1000;
const READS = 600;
const WRITES = { user: 180, anon: 90 };

function globalLimit(req, res, next) {
  const { INTERNAL_TOKEN } = require('../middleware/requireAdmin');
  if (req.method === 'OPTIONS' || req.headers['x-internal-token'] === INTERNAL_TOKEN) return next();
  const write = req.method !== 'GET' && req.method !== 'HEAD';
  const ok = write
    ? hit(`w:${who(req)}`, req.authUser ? WRITES.user : WRITES.anon, MIN)
    : hit(`r:${who(req)}`, READS, MIN);
  if (ok) return next();
  res.set('Retry-After', '60');
  return res.status(429).json({ message: 'יותר מדי פעולות ברצף. אפשר לנסות שוב בעוד דקה' });
}

// פעולה ששולחת התראות לאחרים. המנהל הראשי לא מוגבל
const pushLimit = (name, max = 3, windowMs = 10 * MIN) => (req, res, next) => {
  if (!req.authUser || req.authUser.role === 'admin' || hit(`${name}:${who(req)}`, max, windowMs)) return next();
  return res.status(429).json({ message: 'כבר נשלחו כמה תזכורות. אפשר לשלוח שוב בעוד 10 דקות' });
};

module.exports = { globalLimit, pushLimit, hit, reset: () => buckets.clear() };
