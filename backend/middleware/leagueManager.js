// הרשאת "מנהל ליגה": המנהל הראשי תמיד עובר. מנהל זוטר עובר רק אם הפעולה
// היא על משאב (שבוע, משחק, שחקן) של ליגה שהוא מנהל בה - לפי המשאב עצמו
// כפי שהוא שמור במסד, לא לפי מה שהאפליקציה שלחה.
//
// שימוש: router.post('/x/:weekId', requireLeagueManager(fromWeekParam('weekId')), handler)
const mongoose = require('mongoose');
const { stampAdmin, unauthorized, INTERNAL_TOKEN } = require('./requireAdmin');

const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));

const requireLeagueManager = (resolve) => async (req, res, next) => {
  try {
    if (req.headers['x-internal-token'] === INTERNAL_TOKEN) return next();
    if (!req.authUser) return unauthorized(req, res);
    if (req.authUser.role === 'admin') {
      stampAdmin(req, req.authUser);
      return next();
    }
    const leagueId = await resolve(req);
    if (!leagueId) return res.status(404).json({ message: 'לא נמצא' });
    const Membership = require('../models/Membership');
    const m = await Membership.findOne({ userId: req.authUser._id, privateLeagueId: leagueId, active: true, role: 'manager' }).lean();
    if (!m) return res.status(403).json({ message: 'הפעולה הזו מותרת רק למנהל הליגה' });
    req.managerLeagueId = leagueId;
    // אותה חתימה כמו של מנהל: הפעולה נרשמת ביומן על שמו
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) req.body.adminId = String(req.authUser._id);
    if (req.query && typeof req.query === 'object') req.query.adminId = String(req.authUser._id);
    return next();
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

// ── מאיפה לוקחים את הליגה ─────────────────────────────────────────
const leagueOfWeek = async (weekId) => {
  if (!isId(weekId)) return null;
  const w = await require('../models/Week').findById(weekId, 'privateLeagueId').lean();
  return w?.privateLeagueId || null;
};
const leagueOfMatch = async (matchId) => {
  if (!isId(matchId)) return null;
  const m = await require('../models/Match').findById(matchId, 'weekId').lean();
  return m ? leagueOfWeek(m.weekId) : null;
};

const fromWeekParam = (name = 'weekId') => (req) => leagueOfWeek(req.params[name]);
const fromMatchParam = (name = 'id') => (req) => leagueOfMatch(req.params[name]);
const fromBodyWeek = (name = 'weekId') => (req) => leagueOfWeek(req.body?.[name]);
const fromLeagueParam = (name = 'id') => (req) => (isId(req.params[name]) ? new mongoose.Types.ObjectId(req.params[name]) : null);
// הליגה הנוכחית של הבקשה (X-League) - ליצירת שבוע, משתתפים חודשיים
const fromCurrentLeague = () => (req) => req.league?.id || null;

module.exports = { requireLeagueManager, fromWeekParam, fromMatchParam, fromBodyWeek, fromLeagueParam, fromCurrentLeague, leagueOfWeek, leagueOfMatch };
