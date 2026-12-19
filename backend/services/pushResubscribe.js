// הדפדפן החליף את כתובת הדחיפה של המכשיר (אירוע pushsubscriptionchange
// ב-service worker). עד עכשיו השרת נשאר עם הכתובת הישנה, נכשל עליה ב-410,
// מחק את המכשיר ושלח למנהל "X לא מקבל התראות" - ורק כשהשחקן פתח שוב את
// האפליקציה הוא חובר מחדש. כאן ה-service worker מודיע בעצמו, ברקע.
//
// אין פרטי כניסה ב-service worker. ההוכחה היא הכתובת הישנה: היא מזהה סודי
// של המכשיר שרק השרת והמכשיר מכירים (כמו ב-/notifications/received).
// כתובת שכבר נמחקה (410 הגיע לפני ההודעה מהמכשיר) נמצאת ב-goneEndpoints.
const GONE_KEEP = 5;
const GONE_DAYS = 7;

const validEndpoint = (ep) => typeof ep === 'string' && /^https:\/\//.test(ep) && ep.length <= 1000;
const validSubscription = (s) =>
  !!s && validEndpoint(s.endpoint) &&
  typeof s.keys?.p256dh === 'string' && typeof s.keys?.auth === 'string' &&
  s.keys.p256dh.length <= 200 && s.keys.auth.length <= 100;

// כתובות שמתו לאחרונה נשמרות, כדי שהודעת החלפה שמגיעה באיחור עוד תמצא את השחקן
function rememberGone(user, dead, now = new Date()) {
  if (!user.pushSettings) return;
  const byEp = new Map((user.pushSettings.subscriptions || []).map((s) => [s?.endpoint, s]));
  const fresh = dead.filter(validEndpoint).map((endpoint) => ({
    endpoint, at: now, userAgent: byEp.get(endpoint)?.userAgent || null, model: byEp.get(endpoint)?.model || null
  }));
  const kept = (user.pushSettings.goneEndpoints || []).filter((g) => g && !dead.includes(g.endpoint));
  user.pushSettings.goneEndpoints = [...fresh, ...kept].slice(0, GONE_KEEP);
}

// מחליף במשתמש (מסמך) את הכתובת הישנה בחדשה. מחזיר true אם נמצאה הישנה
function swapSubscription(user, oldEndpoint, subscription, { now = new Date(), env = null } = {}) {
  const ps = user.pushSettings || (user.pushSettings = {});
  const subs = Array.isArray(ps.subscriptions) ? ps.subscriptions : [];
  const live = subs.find((s) => s?.endpoint === oldEndpoint);
  const gone = (ps.goneEndpoints || []).find((g) => g?.endpoint === oldEndpoint && now - new Date(g.at) < GONE_DAYS * 864e5);
  const from = live || gone;
  if (!from) return false;
  const rest = subs.filter((s) => s?.endpoint !== oldEndpoint && s?.endpoint !== subscription.endpoint);
  rest.push({
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime ?? null,
    keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    userAgent: from.userAgent || null,
    model: from.model || null,
    addedAt: now,
    lastSeenAt: now,
    renewedBy: 'sw',
    ...(env ? { env } : {})
  });
  ps.subscriptions = rest;
  ps.goneEndpoints = (ps.goneEndpoints || []).filter((g) => g?.endpoint !== oldEndpoint);
  ps.enabled = true;
  ps.lostAt = null;
  return true;
}

async function resubscribe({ oldEndpoint, subscription } = {}, { User = require('../models/User'), now = new Date(), env = require('./environment').APP_ENV } = {}) {
  if (!validEndpoint(oldEndpoint) || !validSubscription(subscription)) return { ok: false, reason: 'invalid' };
  if (oldEndpoint === subscription.endpoint) return { ok: true, same: true };
  const user = await User.findOne({
    $or: [{ 'pushSettings.subscriptions.endpoint': oldEndpoint }, { 'pushSettings.goneEndpoints.endpoint': oldEndpoint }]
  });
  if (!user || !swapSubscription(user, oldEndpoint, subscription, { now, env })) return { ok: false, reason: 'unknown' };
  if (typeof user.markModified === 'function') user.markModified('pushSettings');
  await user.save();
  console.log(`🔁 [PUSH] ${user.name}: הדפדפן החליף כתובת - חובר מחדש ברקע → ${subscription.endpoint.replace(/^https?:\/\//, '').split('/')[0]}`);
  return { ok: true };
}

module.exports = { resubscribe, swapSubscription, rememberGone };
