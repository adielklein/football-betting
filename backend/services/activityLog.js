// יומן פעילות שחקנים (models/ActivityLog.js) - מה כל שחקן עשה ומתי. נשמר
// במסד ל-90 יום, בשונה מלשונית "לוגים" שמתאפסת בכל הפעלה של השרת.
//
// לעולם לא מפיל את הפעולה עצמה: תקלה ברישום נכתבת ללוג וזהו.
//
// הימור נשמר אוטומטית תוך כדי הקלדה (כל לחיצה על + או -), ולכן שינויים
// באותו הימור בתוך כמה דקות מתאחדים לרשומה אחת: "מ-1:1 ל-2:1", ולא עשר
// רשומות של צעד אחד.
const mongoose = require('mongoose');

const MERGE_MS = 3 * 60 * 1000;
const score = (p) => (p && p.team1Goals != null && p.team2Goals != null ? `${p.team1Goals}-${p.team2Goals}` : null);

// טקסט לרשומת הימור. from=null - הימור חדש
const betDetails = (match, from, to) => {
  const name = match ? `${match.team1} - ${match.team2}` : 'משחק';
  return from ? `${name}: ${from} ← ${to}` : `${name}: ${to}`;
};

// מה לעשות עם שינוי בהימור, מול הרשומה האחרונה של אותו משחק מהדקות
// האחרונות (או null): skip / delete (חזר למה שהיה) / update / create
const planBet = (recent, from, to) => {
  if (!to || from === to) return { op: 'skip' };
  if (recent) {
    const origFrom = recent.meta?.from ?? null;
    if (recent.action === 'bet_change' && origFrom === to) return { op: 'delete' };
    return { op: 'update', from: origFrom };
  }
  return { op: 'create', action: from ? 'bet_change' : 'bet_new', from };
};

const model = () => require('../models/ActivityLog');
const ready = () => mongoose.connection.readyState === 1;

// mergeMs: אם לאותו שחקן יש רשומה מאותו סוג (ועם אותו key, אם ניתן) מהזמן
// הזה - מעדכנים אותה במקום רשומה חדשה. למשל כמה מתגים בהגדרות ברצף, או
// אותו חלון נתונים שנפתח שוב ושוב
const logActivity = async ({ user, action, details, matchId, weekId, meta, mergeMs = 0, key }) => {
  if (!ready() || !user || !user._id) return;
  if (user.role === 'bot') return;
  try {
    const M = model();
    if (mergeMs) {
      const q = { userId: user._id, action, updatedAt: { $gte: new Date(Date.now() - mergeMs) } };
      if (key !== undefined) q['meta.key'] = key;
      const recent = await M.findOne(q).sort({ updatedAt: -1 });
      if (recent) {
        recent.details = details;
        recent.meta = { ...(recent.meta || {}), ...(meta || {}), ...(key !== undefined ? { key } : {}) };
        recent.updatedAt = new Date();
        recent.markModified('meta');
        await recent.save();
        return;
      }
    }
    await M.create({ userId: user._id, userName: user.name || '?', action, details, matchId, weekId, meta: key !== undefined ? { ...(meta || {}), key } : meta });
  } catch (err) {
    console.warn(`⚠️ [activity] ${action} לא נרשם:`, err.message);
  }
};

// שינויים בהגדרות ההתראות, בעברית - רק מה שבאמת השתנה
const PUSH_LABELS = {
  soundEnabled: 'צליל', exactScoreAlerts: 'התראת בול', goalAlerts: 'גולים', redCardAlerts: 'כרטיס אדום',
  matchStartAlerts: 'פתיחת משחק', matchEndAlerts: 'סיום משחק', lateDramaAlerts: 'דרמה בדקה ה-90'
};
const pushSettingsDiff = (before = {}, body = {}) => {
  const out = [];
  if (body.hoursBeforeLock !== undefined && Number(body.hoursBeforeLock) !== Number(before.hoursBeforeLock)) {
    out.push(`תזכורת ${body.hoursBeforeLock} שע' לפני`);
  }
  for (const [k, label] of Object.entries(PUSH_LABELS)) {
    if (body[k] !== undefined && !!body[k] !== !!before[k]) out.push(`${label} ${body[k] ? 'הופעל' : 'כובה'}`);
  }
  return out.join(' · ');
};

// הימור חדש או שינוי (leagueId - הליגה של השבוע). prev/next = { team1Goals, team2Goals }. אם לאותו משחק
// כבר יש רשומה מהדקות האחרונות - מעדכנים אותה (נשאר ה"מ-" המקורי)
const logBet = async ({ user, match, weekId, leagueId = null, prev, next }) => {
  if (!ready() || !user || !user._id || user.role === 'bot') return;
  const to = score(next);
  const from = score(prev);
  if (planBet(null, from, to).op === 'skip') return;
  try {
    const M = model();
    const recent = await M.findOne({
      userId: user._id, matchId: match?._id, action: { $in: ['bet_new', 'bet_change'] },
      updatedAt: { $gte: new Date(Date.now() - MERGE_MS) }
    }).sort({ updatedAt: -1 });
    const plan = planBet(recent, from, to);
    if (plan.op === 'delete') {
      await M.deleteOne({ _id: recent._id });
    } else if (plan.op === 'update') {
      recent.meta = { ...(recent.meta || {}), to };
      recent.details = betDetails(match, plan.from, to);
      recent.updatedAt = new Date();
      recent.markModified('meta');
      await recent.save();
    } else if (plan.op === 'create') {
      await M.create({
        userId: user._id, userName: user.name || '?', action: plan.action,
        details: betDetails(match, plan.from, to), matchId: match?._id, weekId, privateLeagueId: leagueId || null, meta: { from: plan.from, to }
      });
    }
  } catch (err) {
    console.warn('⚠️ [activity] הימור לא נרשם:', err.message);
  }
};

// פתיחת האפליקציה - פעם בשעה לכל היותר לכל שחקן, כדי לדעת מתי נראה לאחרונה
// בלי רשומה על כל חזרה מהרקע
const OPEN_EVERY_MS = 60 * 60 * 1000;
const logAppOpen = async (user, meta) => {
  if (!ready() || !user || !user._id || user.role === 'bot') return;
  try {
    const M = model();
    const last = await M.findOne({ userId: user._id, action: 'app_open' }).sort({ createdAt: -1 }).lean();
    if (last && Date.now() - new Date(last.createdAt).getTime() < OPEN_EVERY_MS) return;
    await M.create({ userId: user._id, userName: user.name || '?', action: 'app_open', details: 'פתיחת האפליקציה', meta });
  } catch (err) {
    console.warn('⚠️ [activity] פתיחה לא נרשמה:', err.message);
  }
};

module.exports = { logActivity, logBet, logAppOpen, betDetails, planBet, pushSettingsDiff, MERGE_MS };
