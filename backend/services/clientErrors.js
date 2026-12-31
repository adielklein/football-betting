// 🐞 מעקב תקלות אצל משתמשים. כל דיווח מהאפליקציה (מסך שקרס, שגיאת
// JavaScript, בקשה לשרת שנכשלה, הרשמה להתראות שנכשלה) נשמר במסד, מקובץ
// עם דיווחים זהים, ומוצג למנהל הראשי בלשונית "תקלות". תקלה חדשה (או תקלה
// שחזרה אחרי שסומנה כמטופלת) שולחת למנהלים פוש - לכל היותר פעם ב-30 דקות.
const crypto = require('crypto');
const { platformFromUserAgent, modelFromUserAgent } = require('./deviceInfo');

const ALERT_GAP_MS = 30 * 60 * 1000;
const MAX_USERS = 30;
const MAX_DEVICES = 6;
const MAX_VERSIONS = 5;
let lastAlertAt = 0;

// אותה תקלה עם מספרים או מזהים אחרים היא אותה תקלה
const normalize = (msg) => String(msg || '')
  .replace(/[a-f0-9]{24}/gi, '#')
  .replace(/https?:\/\/\S+/g, 'URL')
  .replace(/\d+(\.\d+)?/g, '#')
  .trim()
  .slice(0, 200);

const fingerprintOf = ({ kind, screen, message }) => crypto.createHash('sha1')
  .update(`${kind}|${screen}|${normalize(message)}`).digest('hex');

const deviceOf = (ua, model) => {
  const m = String(model || '').trim() || modelFromUserAgent(ua);
  const p = platformFromUserAgent(ua);
  // הדפדפן של סמסונג (ואחרים על בסיס כרום) כותב גם Chrome, ולכן הוא נבדק קודם
  const browser = /SamsungBrowser/i.test(ua || '') ? 'Samsung Internet' : /EdgA?\//i.test(ua || '') ? 'Edge' : /CriOS|Chrome/i.test(ua || '') ? 'Chrome' : /Safari/i.test(ua || '') ? 'Safari' : /Firefox/i.test(ua || '') ? 'Firefox' : '';
  const ios = (String(ua || '').match(/OS (\d+)_/) || [])[1];
  // "Android 10; K" הוא ערך קבוע שדפדפנים חדשים שולחים, לא הגרסה של הטלפון
  const android = /Android 10; K\)/.test(ua || '') ? '' : (String(ua || '').match(/Android (\d+)/) || [])[1];
  const os = ios ? `iOS ${ios}` : android ? `Android ${android}` : '';
  return [m || p || 'לא ידוע', os, browser].filter(Boolean).join(' · ');
};

const bump = (list, label, max) => {
  const out = (list || []).map((d) => ({ label: d.label, count: d.count }));
  const hit = out.find((d) => d.label === label);
  if (hit) hit.count++;
  else out.push({ label, count: 1 });
  return out.sort((a, b) => b.count - a.count).slice(0, max);
};

async function record(report, user, { ua = '', send } = {}) {
  const ClientError = require('../models/ClientError');
  const kind = ['crash', 'error', 'api', 'push'].includes(report.kind) ? report.kind
    : report.screen === 'push-subscribe' ? 'push' : 'crash';
  const clip = (v, n) => String(v || '').slice(0, n);
  const doc = {
    kind,
    screen: clip(report.screen, 60),
    message: clip(report.message, 300),
    stack: clip(report.stack, 800),
    url: clip(report.url, 200)
  };
  const fingerprint = fingerprintOf(doc);
  const now = new Date();
  const device = deviceOf(ua, report.model);
  const version = clip(report.commit, 12);

  const prev = await ClientError.findOne({ fingerprint }).lean();
  const users = prev ? prev.users || [] : [];
  const known = user && users.some((u) => String(u.userId) === String(user._id));
  const nextUsers = user && !known && users.length < MAX_USERS ? [...users, { userId: user._id, name: user.name }] : users;
  const reopened = !!(prev && prev.resolvedAt);
  await ClientError.updateOne({ fingerprint }, {
    $set: {
      ...doc,
      lastAt: now,
      users: nextUsers,
      userCount: (prev?.userCount || 0) + (user && !known ? 1 : 0),
      devices: bump(prev?.devices, device, MAX_DEVICES),
      versions: version ? [...new Set([version, ...(prev?.versions || [])])].slice(0, MAX_VERSIONS) : (prev?.versions || []),
      resolvedAt: null,
      ...(reopened ? { reopenedAt: now } : {})
    },
    $inc: { count: 1 },
    $setOnInsert: { firstAt: now }
  }, { upsert: true });

  const isNew = !prev;
  if ((isNew || reopened) && user?.role !== 'admin') {
    await alertAdmins({ ...doc, device, userName: user?.name, reopened }, { send }).catch(() => {});
  }
  return { isNew, reopened, fingerprint };
}

// כותרת קריאה לתקלה - גם לפוש וגם למסך (אותו מילון בצד הלקוח)
const SCREENS = { betting: 'הימורים', leaderboard: 'טבלה', stats: 'סטטיסטיקה', settings: 'הגדרות', manage: 'ניהול', app: 'האפליקציה' };
const titleOf = ({ kind, screen, message }) => {
  if (kind === 'push') return 'הרשמה להתראות נכשלה';
  if (kind === 'api') {
    if (/\/bets\b/.test(message) && /^(POST|PUT)/.test(message)) return 'שמירת הימור נכשלה';
    return 'בקשה לשרת נכשלה';
  }
  const name = SCREENS[String(screen).replace(/^(player|admin):/, '')] || (String(screen).startsWith('admin:') ? 'ניהול' : '');
  if (kind === 'crash') return name ? `מסך ${name} קרס` : 'מסך קרס';
  return 'שגיאה באפליקציה';
};

async function alertAdmins(e, { send, now = Date.now() } = {}) {
  if (now - lastAlertAt < ALERT_GAP_MS) return false;
  lastAlertAt = now;
  const User = require('../models/User');
  const admins = await User.find({ role: 'admin' }, '_id').lean();
  if (!admins.length) return false;
  const title = `🐞 ${e.reopened ? 'תקלה חזרה' : 'תקלה חדשה'}: ${titleOf(e)}`;
  const body = [e.userName, e.device].filter(Boolean).join(' · ');
  const sendTo = send || require('./pushNotifications').sendNotificationToUsers;
  await sendTo(admins.map((a) => a._id), title, body, { type: 'client_error', url: '/#/admin/system/errors', tag: 'client-error' });
  return true;
}

const resetAlerts = () => { lastAlertAt = 0; };

module.exports = { record, normalize, fingerprintOf, deviceOf, titleOf, alertAdmins, resetAlerts, ALERT_GAP_MS };
