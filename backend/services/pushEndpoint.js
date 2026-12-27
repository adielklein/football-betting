// כתובת דחיפה מגיעה מהלקוח, והשרת שולח אליה בקשות. בלי בדיקה, משתמש היה
// יכול לרשום כל כתובת ולגרום לשרת לפנות אליה. לכן רק שירותי הדחיפה של
// הדפדפנים: Google (כרום, סמסונג, אדג' באנדרואיד), Apple, Microsoft, Mozilla.
const HOSTS = ['googleapis.com', 'google.com', 'push.apple.com', 'notify.windows.com', 'wns.windows.com', 'push.services.mozilla.com'];
const MAX_DEVICES = 15;

const validEndpoint = (ep) => {
  if (typeof ep !== 'string' || ep.length > 1000) return false;
  try {
    const u = new URL(ep);
    return u.protocol === 'https:' && !u.port && !u.username && HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch { return false; }
};

// רק השדות שנחוצים לשליחה, או null
const cleanSubscription = (s) => {
  const k = s && typeof s === 'object' ? s.keys : null;
  if (!k || !validEndpoint(s.endpoint) || typeof k.p256dh !== 'string' || typeof k.auth !== 'string') return null;
  if (k.p256dh.length > 200 || k.auth.length > 100) return null;
  return { endpoint: s.endpoint, expirationTime: Number.isFinite(s.expirationTime) ? s.expirationTime : null, keys: { p256dh: k.p256dh, auth: k.auth } };
};

module.exports = { validEndpoint, cleanSubscription, MAX_DEVICES };
