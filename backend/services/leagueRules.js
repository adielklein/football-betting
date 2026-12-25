// כללי ליגה מיוחדים (PrivateLeague.rules): משחק בוסט, בול במשחק שערים, ונגד הזרם.
// כבויים כברירת מחדל; כלל שהודלק חל מיד, על כל שבוע שהניקוד שלו מחושב מעכשיו.

const DEFAULTS = { boost: { enabled: false, multiplier: 2 }, bigExact: { enabled: false, minGoals: 5, points: 4 }, contrarian: { enabled: false, points: 1 }, extraTime: { enabled: false, points: 1 } };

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
  contrarian: {
    enabled: !!r.contrarian?.enabled,
    points: clampInt(r.contrarian?.points, 1, 3, DEFAULTS.contrarian.points)
  },
  extraTime: {
    enabled: !!r.extraTime?.enabled,
    points: clampInt(r.extraTime?.points, 1, 5, DEFAULTS.extraTime.points)
  }
});

// מה שהלקוח שלח לעדכון - רק השדות שהגיעו, מעל מה ששמור
const merge = (saved, patch = {}) => normalize({
  boost: { ...normalize(saved).boost, ...(patch.boost || {}) },
  bigExact: { ...normalize(saved).bigExact, ...(patch.bigExact || {}) },
  contrarian: { ...normalize(saved).contrarian, ...(patch.contrarian || {}) },
  extraTime: { ...normalize(saved).extraTime, ...(patch.extraTime || {}) }
});

// הכללים שבתוקף, בצורה ש-calculateBetPoints מקבל. null = אין
// הימור הארכה קיים רק בליגה שנספרת לפי 90 דקות
const effective = (rules, scoringMode = '90') => {
  const r = normalize(rules || {});
  const et = r.extraTime.enabled && scoringMode !== 'full';
  if (!r.boost.enabled && !r.bigExact.enabled && !r.contrarian.enabled && !et) return null;
  return {
    boost: r.boost.enabled ? { multiplier: r.boost.multiplier } : null,
    bigExact: r.bigExact.enabled ? { minGoals: r.bigExact.minGoals, points: r.bigExact.points } : null,
    contrarian: r.contrarian.enabled ? { points: r.contrarian.points } : null,
    extraTime: et ? { points: r.extraTime.points } : null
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
  const w = weekOrId.privateLeagueId !== undefined ? weekOrId : await Week.findById(id, 'privateLeagueId').lean();
  const lg = w?.privateLeagueId ? await PrivateLeague.findById(w.privateLeagueId, 'rules scoringMode').lean() : null;
  const rules = lg ? effective(lg.rules, lg.scoringMode) : null;
  cache.set(id, { rules, at: Date.now() });
  return rules;
};
const forget = () => cache.clear();

// משחקי הבוסט של שבועות: Set של "userId:matchId"
const boostKeys = async (weekIds) => {
  const ids = (Array.isArray(weekIds) ? weekIds : [weekIds]).filter(Boolean);
  if (!ids.length) return new Set();
  const Boost = require('../models/Boost');
  const list = await Boost.find({ weekId: { $in: ids } }, 'userId matchId').lean();
  return new Set(list.map((b) => `${b.userId}:${b.matchId}`));
};
const keyOf = (bet) => `${bet.userId?._id || bet.userId}:${bet.matchId?._id || bet.matchId}`;
// מסמן boost: true על הימורים (אובייקטים רגילים) לפי הבוסטים של השבועות
const markBoosts = (bets, keys) => bets.map((b) => (keys.has(keyOf(b)) ? { ...(typeof b.toObject === 'function' ? b.toObject() : b), boost: true } : b));

module.exports = { DEFAULTS, normalize, merge, effective, rulesOfWeek, forget, boostKeys, keyOf, markBoosts };
