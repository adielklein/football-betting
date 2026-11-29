// הגדרות מערכת (models/AppSetting.js), עם ברירות מחדל וזיכרון קצר.
//
// leagueCreation - מי רשאי לפתוח ליגה פרטית (ולהפוך למנהל שלה):
//   mode: 'off'      - רק המנהל הראשי פותח ליגות וממנה מנהלים (ברירת מחדל)
//         'selected' - רק משתמשים שהמנהל הראשי סימן (User.canCreateLeagues)
//         'all'      - כל שחקן
//   והמגבלות ששומרות על המסלול החינמי
const DEFAULTS = {
  leagueCreation: { mode: 'off', maxPerCreator: 2, maxMembers: 40, maxLeagues: 15, idleDays: 60 },
  // מחיקת ליגה: כמה ימים היא נשמרת לשחזור, והאם מחיקה סופית רק באישור
  // המנהל הראשי (אז היא לא נמחקת לבד אף פעם)
  leagueDeletion: { graceDays: 30, requireApproval: false }
};
const TTL_MS = 30 * 1000;
const cache = new Map();

const getSetting = async (key) => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value = DEFAULTS[key];
  try {
    const AppSetting = require('../models/AppSetting');
    const doc = await AppSetting.findOne({ key }).lean();
    if (doc && doc.value && typeof doc.value === 'object') value = { ...DEFAULTS[key], ...doc.value };
    else if (doc) value = doc.value;
  } catch (e) { /* בלי מסד - ברירת המחדל */ }
  cache.set(key, { at: Date.now(), value });
  return value;
};

// ניקוי ובדיקת ערכים לפני שמירה
const sanitizeLeagueCreation = (v = {}) => {
  const d = DEFAULTS.leagueCreation;
  const int = (x, min, max, def) => {
    const n = Math.round(Number(x));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  return {
    mode: ['off', 'selected', 'all'].includes(v.mode) ? v.mode : d.mode,
    maxPerCreator: int(v.maxPerCreator, 1, 10, d.maxPerCreator),
    maxMembers: int(v.maxMembers, 2, 200, d.maxMembers),
    maxLeagues: int(v.maxLeagues, 1, 100, d.maxLeagues),
    idleDays: int(v.idleDays, 7, 365, d.idleDays)
  };
};

const sanitizeLeagueDeletion = (v = {}) => {
  const d = DEFAULTS.leagueDeletion;
  const n = Math.round(Number(v.graceDays));
  return {
    graceDays: Number.isFinite(n) ? Math.min(365, Math.max(1, n)) : d.graceDays,
    requireApproval: v.requireApproval === undefined ? d.requireApproval : !!v.requireApproval
  };
};

const setSetting = async (key, value) => {
  const AppSetting = require('../models/AppSetting');
  await AppSetting.updateOne({ key }, { $set: { value, updatedAt: new Date() } }, { upsert: true });
  cache.delete(key);
  return getSetting(key);
};

// האם המשתמש רשאי לפתוח ליגה עכשיו. מחזיר { ok, reason }
const canCreateLeague = ({ user, settings, ownedCount, totalLeagues }) => {
  if (!user) return { ok: false, reason: 'נדרשת התחברות' };
  if (user.role === 'admin') return { ok: true };
  if (user.role === 'bot') return { ok: false, reason: 'לא זמין' };
  if (settings.mode === 'off') return { ok: false, reason: 'פתיחת ליגות סגורה כרגע' };
  if (settings.mode === 'selected' && !user.canCreateLeagues) return { ok: false, reason: 'אין לך הרשאה לפתוח ליגה' };
  if (ownedCount >= settings.maxPerCreator) return { ok: false, reason: `אפשר לפתוח עד ${settings.maxPerCreator} ליגות` };
  if (totalLeagues >= settings.maxLeagues) return { ok: false, reason: 'הגענו למספר הליגות המרבי במערכת' };
  return { ok: true };
};

module.exports = { getSetting, setSetting, sanitizeLeagueCreation, sanitizeLeagueDeletion, canCreateLeague, DEFAULTS };
