// כללי ליגה מיוחדים (PrivateLeague.rules): משחק בוסט ובול במשחק שערים.
// הכללים חלים משבוע של חודש from (YYYY-MM) והלאה, כדי שאפשר יהיה להדליק
// אותם היום ושייכנסו לתוקף רק בחודש הבא. החודש של שבוע הוא week.month
// (אותו חודש של הטבלה החודשית), והשנה נגזרת מהעונה: "2026-27" - יולי עד
// דצמבר ב-2026, ינואר עד יוני ב-2027.

const DEFAULTS = { boost: { enabled: false, multiplier: 2 }, bigExact: { enabled: false, minGoals: 5, points: 4 }, from: null };

const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// מה ששמור בליגה, עם ברירות מחדל
const normalize = (r = {}) => ({
  boost: {
    enabled: !!r.boost?.enabled,
    multiplier: clampInt(r.boost?.multiplier, 2, 3, DEFAULTS.boost.multiplier)
  },
  bigExact: {
    enabled: !!r.bigExact?.enabled,
    minGoals: clampInt(r.bigExact?.minGoals, 2, 12, DEFAULTS.bigExact.minGoals),
    points: clampInt(r.bigExact?.points, 4, 10, DEFAULTS.bigExact.points)
  },
  from: /^\d{4}-(0[1-9]|1[0-2])$/.test(String(r.from || '')) ? String(r.from) : null
});

// מה שהלקוח שלח לעדכון - רק השדות שהגיעו, מעל מה ששמור
const merge = (saved, patch = {}) => normalize({
  boost: { ...normalize(saved).boost, ...(patch.boost || {}) },
  bigExact: { ...normalize(saved).bigExact, ...(patch.bigExact || {}) },
  from: patch.from !== undefined ? patch.from : normalize(saved).from
});

// "2026-12" של שבוע
const weekYm = (week) => {
  const m = Number(week?.month);
  if (!m) return null;
  const y0 = Number(String(week.season || '').slice(0, 4));
  if (!y0) return null;
  const y = m >= 7 ? y0 : y0 + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
};

// הכללים שבתוקף בשבוע הזה, בצורה ש-calculateBetPoints מקבל. null = אין
const effective = (rules, week) => {
  const r = normalize(rules || {});
  if (!r.boost.enabled && !r.bigExact.enabled) return null;
  if (r.from) {
    const ym = weekYm(week);
    if (!ym || ym < r.from) return null;
  }
  return {
    boost: r.boost.enabled ? { multiplier: r.boost.multiplier } : null,
    bigExact: r.bigExact.enabled ? { minGoals: r.bigExact.minGoals, points: r.bigExact.points } : null
  };
};

// הכללים של שבוע לפי הליגה שלו, עם מטמון קצר (נמחק בכל שינוי כללים)
const cache = new Map();
const rulesOfWeek = async (weekOrId) => {
  if (!weekOrId) return null;
  const Week = require('../models/Week');
  const PrivateLeague = require('../models/PrivateLeague');
  const id = String(weekOrId._id || weekOrId);
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < 2 * 60e3) return hit.rules;
  const w = weekOrId.month && weekOrId.privateLeagueId !== undefined ? weekOrId : await Week.findById(id, 'month season privateLeagueId').lean();
  const lg = w?.privateLeagueId ? await PrivateLeague.findById(w.privateLeagueId, 'rules').lean() : null;
  const rules = lg ? effective(lg.rules, w) : null;
  cache.set(id, { rules, at: Date.now() });
  return rules;
};
const forget = () => cache.clear();

// החודש הבא, לברירת המחדל של "בתוקף החל מ"
const nextMonth = (now = new Date()) => {
  const d = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

module.exports = { DEFAULTS, normalize, merge, weekYm, effective, rulesOfWeek, forget, nextMonth };
