// תזכורת תשלום חודשית: מנהל הליגה (או המנהל הראשי) בוחר כמה ימים לפני סוף
// החודש ובאיזו שעה, והתזכורת נשלחת פעם אחת בחודש רק למי שלא סימן
// "שילמתי" (מי שסימן וממתין לאישור לא מקבל). לחיצה פותחת את קבוצת הביט.
// ההגדרות ב-PrivateLeague.payReminder, השליחה מה-cron של התזכורות.
const { monthKey } = require('./payments');

const DAYS = [0, 3, 5, 7];          // 0 = ביום האחרון של החודש
const HOURS = [10, 13, 18, 20, 22];
const DEFAULTS = { enabled: false, daysBefore: 3, hour: 20, text: 'random', customTitle: '', customBody: '' };

const daysWord = (d) => (d <= 0 ? 'היום' : d === 1 ? 'יום אחד' : `${d} ימים`);
const leftLine = (d) => (d <= 0 ? 'היום החודש נגמר' : `נשארו ${daysWord(d)} לחודש`);

// הטקסטים. d = כמה ימים נשארו עד סוף החודש
const TEXTS = [
  { key: 'minute87', title: '⏱️ דקה 87', body: () => 'החודש כמעט נגמר, והתשלום עדיין 0:0' },
  { key: 'stoppage', title: '🕐 תוספת זמן', body: (d) => `${leftLine(d)}, והתשלום לליגה עוד לא נכנס` },
  { key: 'ticket', title: '🎟️ בלי כרטיס לא נכנסים', body: () => 'התשלום החודשי עוד פתוח. לחיצה ואתם בפנים' },
  { key: 'goal', title: '🧤 עוד לא נעלתם את השער', body: (d) => `התשלום לליגה עדיין לא הגיע. ${d <= 0 ? 'נשאר היום' : daysWord(d)} לסגור את זה` },
  { key: 'friendly', title: '🔔 תזכורת ידידותית (בינתיים)', body: () => 'התשלום לליגה עוד לא נכנס. לחיצה פותחת את הביט' }
];

const settingsOf = (lg) => ({ ...DEFAULTS, ...((lg && lg.payReminder) || {}) });

// הטקסט שיישלח. random - אחד מהרשימה באקראי
const buildMessage = (cfg, daysLeft, leagueName, rnd = Math.random) => {
  let title;
  let body;
  if (cfg.text === 'custom' && String(cfg.customTitle || '').trim()) {
    title = String(cfg.customTitle).trim();
    body = String(cfg.customBody || '').trim() || 'התשלום לליגה עוד לא נכנס. לחיצה פותחת את הביט';
  } else {
    const t = TEXTS.find((x) => x.key === cfg.text) || TEXTS[Math.floor(rnd() * TEXTS.length) % TEXTS.length];
    title = t.title;
    body = t.body(daysLeft);
  }
  return { title, body: leagueName ? `${leagueName} · ${body}` : body };
};

// שעון ישראל: חלקי התאריך של רגע מסוים
const ilParts = (date) => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const g = (t) => Number(p.find((x) => x.type === t).value);
  return { y: g('year'), m: g('month'), d: g('day'), h: g('hour') };
};
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// מתי התזכורת של החודש של now (בשעון ישראל): יום ושעה
const dueOf = (cfg, now = new Date()) => {
  const { y, m } = ilParts(now);
  const last = daysInMonth(y, m);
  const day = Math.max(1, last - (Number(cfg.daysBefore) || 0));
  return { y, m, day, hour: Number(cfg.hour), last };
};

// הגיע הזמן? (היום והשעה עברו, באותו חודש)
const isDue = (cfg, now = new Date()) => {
  const { d, h } = ilParts(now);
  const due = dueOf(cfg, now);
  return d > due.day || (d === due.day && h >= due.hour);
};

const daysLeftNow = (now = new Date()) => {
  const { y, m, d } = ilParts(now);
  return daysInMonth(y, m) - d;
};

// מי לא שילם החודש: חברים פעילים (בלי אדמינים ו-McCannkey), שאין להם תשלום
// מסומן (ממתין או שולם)
const unpaidIds = async (leagueId, month = monthKey()) => {
  const Membership = require('../models/Membership');
  const Payment = require('../models/Payment');
  const User = require('../models/User');
  const members = await Membership.find({ privateLeagueId: leagueId, active: true }).distinct('userId');
  const marked = new Set((await Payment.find({ privateLeagueId: leagueId, month, status: { $in: ['pending', 'paid'] } }).distinct('userId')).map(String));
  // מי שלא משתתף בחודש לא חייב, ולא מקבל תזכורת
  for (const id of await require('./monthStatus').excludedIn(leagueId, month)) marked.add(id);
  const players = await User.find({ _id: { $in: members.filter((id) => !marked.has(String(id))) }, role: { $nin: ['admin', 'bot'] } }, '_id name').lean();
  return players;
};

// שליחה לליגה אחת. מחזיר { sent, reached, title }
const sendForLeague = async (lg, { sentBy = null, now = new Date() } = {}) => {
  if (!lg || !lg.payLink) return { skipped: 'no-link', reached: 0 };
  const cfg = settingsOf(lg);
  const players = await unpaidIds(lg._id, monthKey(now));
  if (!players.length) return { skipped: 'all-paid', reached: 0 };
  const { title, body } = buildMessage(cfg, daysLeftNow(now), lg.name);
  const track = require('./pushTracking');
  const { sendNotificationToUsers } = require('./pushNotifications');
  const nid = await track.startSent({ kind: 'pay', title, body, privateLeagueId: lg._id, sentBy });
  const result = await sendNotificationToUsers(players.map((p) => p._id), title, body, {
    type: 'pay_reminder', url: lg.payLink, nid, leagueId: String(lg._id)
  });
  await track.finishSent(nid, result);
  return { reached: (result && result.reachedIds ? result.reachedIds.length : 0), recipients: players.length, title };
};

// ה-cron: כל ליגה שהפעילה, שעוד לא נשלח לה החודש ושהגיע הזמן
const runPayReminders = async ({ now = new Date() } = {}) => {
  const PrivateLeague = require('../models/PrivateLeague');
  const month = monthKey(now);
  const leagues = await PrivateLeague.find({ 'payReminder.enabled': true, payLink: { $nin: [null, ''] }, active: { $ne: false }, deletedAt: null }).lean();
  let sent = 0;
  for (const lg of leagues) {
    const cfg = settingsOf(lg);
    if (cfg.lastSentMonth === month || !isDue(cfg, now)) continue;
    // קודם מסמנים, אחר כך שולחים: גם אם שני cron רצים במקביל - פעם אחת
    const claimed = await PrivateLeague.updateOne({ _id: lg._id, 'payReminder.lastSentMonth': { $ne: month } }, { $set: { 'payReminder.lastSentMonth': month } });
    if (!claimed.modifiedCount) continue;
    try {
      const r = await sendForLeague(lg, { now });
      if (r.reached) sent++;
      console.log(`💳 [pay-reminder] ${lg.name}: ${r.skipped || `${r.reached}/${r.recipients}`}`);
    } catch (e) {
      console.warn(`⚠️ [pay-reminder] ${lg.name}:`, e.message);
    }
  }
  return sent;
};

module.exports = { TEXTS, DAYS, HOURS, DEFAULTS, settingsOf, buildMessage, dueOf, isDue, daysLeftNow, unpaidIds, sendForLeague, runPayReminders };
