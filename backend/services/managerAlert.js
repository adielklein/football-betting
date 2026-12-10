// התראה למנהלים לפני נעילה: "5 שחקנים עוד לא הימרו", עם כפתור ששולח להם
// תזכורת בלחיצה אחת. מנהל ליגה פרטית מקבל רק על הליגה שלו, והמנהל הראשי
// על הליגה הראשית. כל אחד בוחר בהגדרות ההתראות אם לקבל, כמה שעות לפני
// (ברירת מחדל 3 - שעה לפני התזכורת האוטומטית לשחקנים, כדי שלא יישלחו
// שתיים ברצף), ואם לקבל גם "כל השחקנים הימרו".
//
// פעם אחת לכל מנהל לכל מועד נעילה (בנעילה לפי משחק - לכל משחק קרוב).
// הסימון נשמר על השבוע (managerAlertsSent) ושורד הפעלה מחדש.
const Week = require('../models/Week');
const User = require('../models/User');
const { sign, verify, publicApi } = require('./pushTracking');

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_HOURS = 3;

const inTime = (msLeft) => {
  const hours = msLeft / HOUR_MS;
  if (hours < 1) return `בעוד ${Math.max(1, Math.round(hours * 60))} דקות`;
  if (hours < 1.5) return 'בעוד שעה';
  if (hours < 2.5) return 'בעוד שעתיים';
  return `בעוד ${Math.round(hours)} שעות`;
};

// "טל, יואב, שירה ועוד 2"
const namesLine = (names, max = 3) => {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} ועוד ${rest}` : shown.join(', ');
};

// נוסח ההתראה. pending = שמות מי שחסר לו
const alertText = ({ week, pending, msLeft, perMatch }) => {
  const title = pending.length === 1 ? `👀 חסר הימור של ${pending[0]}` : `👀 ${pending.length} שחקנים עוד לא הימרו`;
  const what = perMatch ? `המשחק הקרוב ב${week.name} מתחיל` : `${week.name} ננעל`;
  return { title, body: `${what} ${inTime(msLeft)}${pending.length > 1 ? `: ${namesLine(pending)}` : ''}` };
};

const allBetText = ({ week, msLeft }) => ({
  title: '🎉 כל השחקנים הימרו',
  body: `${week.name} - כולם מילאו, ${inTime(msLeft).replace('בעוד', 'עוד')} לנעילה`
});

// מי מנהל את הליגה של השבוע: מנהלי הליגה, ובליגה הראשית - גם המנהלים הראשיים
const managersOf = async (week) => {
  const Membership = require('../models/Membership');
  const ids = week.privateLeagueId
    ? await Membership.find({ privateLeagueId: week.privateLeagueId, role: 'manager', active: true }).distinct('userId')
    : [];
  const { mainLeagueId } = require('./leagueMigration');
  const main = await mainLeagueId().catch(() => null);
  const isMain = !week.privateLeagueId || (main && String(main) === String(week.privateLeagueId));
  return User.find({
    $or: [{ _id: { $in: ids } }, ...(isMain ? [{ role: 'admin' }] : [])],
    'pushSettings.enabled': true
  }, 'name role pushSettings.managerAlerts pushSettings.managerAlertHours pushSettings.managerAllBetAlert').lean();
};

// האם המשתמש מנהל את הליגה של השבוע (לכפתור שבהתראה)
const canManage = async (userId, week) => {
  const u = await User.findById(userId, 'role').lean();
  if (!u) return false;
  if (u.role === 'admin') return true;
  if (!week.privateLeagueId) return false;
  return !!(await require('../models/Membership').exists({ userId, privateLeagueId: week.privateLeagueId, role: 'manager', active: true }));
};

/**
 * מה לשלוח עכשיו. אינו שולח - רק בוחר (לבדיקות ולתצוגה מקדימה).
 * data - מה ש-loadPending מחזיר (routes/notifications)
 */
const planAlerts = ({ week, data, managers, now = Date.now() }) => {
  const deadline = data.slot ? data.slot.at : new Date(week.lockTime).getTime();
  const msLeft = deadline - now;
  if (!(msLeft > 0)) return [];
  const sent = new Set(week.managerAlertsSent || []);
  const pending = data.pending || [];
  const total = pending.length + (data.complete || []).length;
  const out = [];
  for (const m of managers) {
    const ps = m.pushSettings || {};
    const id = String(m._id);
    if (pending.length > 0) {
      if (ps.managerAlerts === false) continue;
      const hours = Math.min(Math.max(Number(ps.managerAlertHours) || DEFAULT_HOURS, 1), 6);
      if (msLeft > hours * HOUR_MS) continue;
      const key = `${id}:${deadline}`;
      if (sent.has(key)) continue;
      out.push({ userId: m._id, key, kind: 'missing', deadline, msLeft });
    } else if (total > 0 && ps.managerAllBetAlert === true) {
      const key = `all:${id}:${deadline}`;
      if (sent.has(key)) continue;
      out.push({ userId: m._id, key, kind: 'all', deadline, msLeft });
    }
  }
  return out;
};

const runManagerAlerts = async ({ dryRun = false, now = new Date() } = {}) => {
  const { loadPending } = require('../routes/notifications');
  const { sendNotificationToUsers } = require('./pushNotifications');
  const { leagueName, prefixed } = require('./leagueNotify');
  const weeks = await Week.find({ active: true, locked: false, lockTime: { $gt: now } }).lean();
  const report = [];
  for (const week of weeks) {
    const data = await loadPending(week._id);
    if (!data) continue;
    const managers = await managersOf(week);
    const plan = planAlerts({ week, data, managers, now: now.getTime() });
    if (plan.length === 0) continue;
    const pendingNames = data.pending.map((r) => r.name);
    const notifiable = data.pending.some((r) => r.canBeNotified);
    // בליגה פרטית - שם הליגה בכותרת
    const { mainLeagueId } = require('./leagueMigration');
    const main = await mainLeagueId().catch(() => null);
    const lgName = week.privateLeagueId && String(week.privateLeagueId) !== String(main) ? await leagueName(week.privateLeagueId) : null;
    const api = publicApi();
    for (const p of plan) {
      const text = p.kind === 'missing'
        ? alertText({ week, pending: pendingNames, msLeft: p.msLeft, perMatch: !!data.slot })
        : allBetText({ week, msLeft: p.msLeft });
      const mgr = managers.find((m) => String(m._id) === String(p.userId));
      const uid = String(p.userId);
      const withButton = p.kind === 'missing' && notifiable && !!api;
      report.push({ week: week.name, to: mgr?.name, kind: p.kind, ...text, button: withButton });
      if (dryRun) continue;
      await sendNotificationToUsers([p.userId], prefixed(lgName, text.title), text.body, {
        type: withButton ? 'manager_alert' : 'manager_info',
        weekId: String(week._id),
        url: mgr?.role === 'admin' ? '/#/admin/system/push?tab=pending' : '/#/manage',
        dedupeKey: `mgr:${p.key}`,
        ...(withButton ? { nudge: { url: `${api}/notifications/manager-nudge`, weekId: String(week._id), uid, deadline: p.deadline, t: sign('nudge', week._id, uid, p.deadline) } } : {})
      });
      await Week.updateOne({ _id: week._id }, { $addToSet: { managerAlertsSent: p.key } });
      console.log(`👀 [MANAGER] ${week.name}: "${text.title}" → ${mgr?.name}`);
    }
  }
  return report;
};

// הכפתור "לשלוח להם תזכורת" שבהתראה: מאומת בחתימה, פעם אחת לכל מועד
const nudgeFromAlert = async ({ weekId, uid, deadline, t }, runNudge) => {
  if (!/^[a-f0-9]{24}$/i.test(String(weekId || '')) || !/^[a-f0-9]{24}$/i.test(String(uid || ''))) return { ok: false, status: 400 };
  if (!verify(t, 'nudge', weekId, uid, deadline)) return { ok: false, status: 403 };
  const week = await Week.findById(weekId, 'name privateLeagueId managerNudgesSent').lean();
  if (!week) return { ok: false, status: 404 };
  if (!(await canManage(uid, week))) return { ok: false, status: 403 };
  const key = String(deadline);
  if ((week.managerNudgesSent || []).includes(key)) return { ok: true, already: true, message: 'תזכורת כבר נשלחה' };
  // מסמנים לפני השליחה, כדי ששתי לחיצות מהירות (שני מנהלים) לא ישלחו פעמיים
  const claim = await Week.updateOne({ _id: weekId, managerNudgesSent: { $ne: key } }, { $addToSet: { managerNudgesSent: key } });
  if (claim.modifiedCount === 0) return { ok: true, already: true, message: 'תזכורת כבר נשלחה' };
  const r = await runNudge(weekId, { sentBy: uid });
  return { ok: true, users: r?.users || 0, message: r?.users ? `נשלחה תזכורת ל-${r.users} שחקנים` : 'אין למי לשלוח' };
};

module.exports = { runManagerAlerts, planAlerts, alertText, allBetText, nudgeFromAlert, namesLine, DEFAULT_HOURS };
