// הפרדה בין ליגות פרטיות: כל בקשה יודעת באיזו ליגה היא (req.league), וכל
// קריאה של נתונים מסוננת לפיה. מתוך ליגה אחת אין שום דרך לראות משהו
// מליגה אחרת - לא שבועות, לא הימורים, לא שמות.
//
// איך נקבעת הליגה של הבקשה:
// - שחקן: הכותרת X-League, אם הוא באמת חבר בה. אחרת - הליגה האחרונה
//   שבחר (lastLeagueId), ואחרת הראשונה שהצטרף אליה. בלי אף חברות - אין
//   ליגה, ואין נתונים.
// - מנהל ראשי: הליגה שבכותרת, ואם אין כותרת - בלי סינון (פאנל הניהול
//   רואה הכל, עד שיהיה בו בורר ליגה).
// - קריאה פנימית של השרת לעצמו (cron) - בלי סינון.
const mongoose = require('mongoose');
const { INTERNAL_TOKEN } = require('../middleware/requireAdmin');

// מזהה שלא קיים: סינון "שום דבר" בשאילתות, למי שאין לו ליגה
const NOTHING = new mongoose.Types.ObjectId('000000000000000000000000');

const isId = (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

// מתוך החברויות של שחקן: הליגה שביקש (אם הוא חבר בה), אחרת האחרונה שבחר,
// אחרת הראשונה. ליגה שאינו חבר בה לעולם לא נבחרת
const pickLeague = (memberships, wanted, last) => {
  if (!memberships || !memberships.length) return null;
  return memberships.find((m) => sameId(m.privateLeagueId, wanted))
    || memberships.find((m) => sameId(m.privateLeagueId, last))
    || memberships[0];
};

// middleware: אחרי authenticate. ממלא req.league = { id, role, all }
//   id   - הליגה (ObjectId) או null
//   role - 'admin' | 'manager' | 'player' | null
//   all  - true = בלי סינון (מנהל ראשי בלי כותרת, או קריאה פנימית)
async function leagueContext(req, res, next) {
  req.league = { id: null, role: null, all: false };
  try {
    if (req.headers['x-internal-token'] === INTERNAL_TOKEN) {
      req.league = { id: null, role: 'admin', all: true };
      return next();
    }
    const user = req.authUser;
    if (!user) return next();
    const wanted = isId(req.headers['x-league']) ? req.headers['x-league'] : null;

    if (user.role === 'admin') {
      if (wanted) {
        const PrivateLeague = require('../models/PrivateLeague');
        const exists = await PrivateLeague.exists({ _id: wanted });
        if (exists) req.league = { id: new mongoose.Types.ObjectId(wanted), role: 'admin', all: false };
        else req.league = { id: null, role: 'admin', all: true };
      } else {
        req.league = { id: null, role: 'admin', all: true };
      }
      return next();
    }

    const Membership = require('../models/Membership');
    let mine = await Membership.find({ userId: user._id, active: true }, 'privateLeagueId role joinedAt').sort({ joinedAt: 1 }).lean();
    if (!mine.length) return next();
    // ליגה מושהית (על ידי המנהל הראשי) - לא נפתחת לשחקנים
    const PrivateLeague = require('../models/PrivateLeague');
    const live = new Set((await PrivateLeague.find({ _id: { $in: mine.map((m) => m.privateLeagueId) }, active: { $ne: false } }, '_id').lean()).map((l) => String(l._id)));
    mine = mine.filter((m) => live.has(String(m.privateLeagueId)));
    if (!mine.length) return next();
    const pick = pickLeague(mine, wanted, user.lastLeagueId);
    req.league = { id: pick.privateLeagueId, role: pick.role, all: false };
  } catch (err) {
    console.warn('⚠️ [leagues] קביעת ליגה לבקשה נכשלה:', err.message);
  }
  return next();
}

// סינון לשאילתה על אוסף שיש בו privateLeagueId (שבועות, החרגות, הודעות)
const leagueFilter = (req) => (req.league?.all ? {} : { privateLeagueId: req.league?.id || NOTHING });

// השבוע - רק אם הוא בליגה של הבקשה. אחרת null (והנתיב מחזיר "לא נמצא")
const weekInScope = async (req, weekId, projection) => {
  if (!isId(String(weekId || ''))) return null;
  const Week = require('../models/Week');
  const week = await Week.findById(weekId, projection).lean();
  if (!week) return null;
  if (req.league?.all) return week;
  return sameId(week.privateLeagueId, req.league?.id) ? week : null;
};

// משחק - דרך השבוע שלו
const matchInScope = async (req, matchId) => {
  if (!isId(String(matchId || ''))) return null;
  const Match = require('../models/Match');
  const match = await Match.findById(matchId, 'weekId').lean();
  if (!match) return null;
  return (await weekInScope(req, match.weekId, '_id privateLeagueId')) ? match : null;
};

// מזהי השבועות של הליגה (לשאילתות על ניקוד והימורים שאין בהם ליגה)
const leagueWeekIds = async (req) => {
  const Week = require('../models/Week');
  return Week.find(leagueFilter(req)).distinct('_id');
};

// חברי הליגה הפעילים (מזהי משתמשים). לליגה ספציפית - גם כשהבקשה של מנהל
const memberIds = async (leagueId) => {
  if (!leagueId) return [];
  const Membership = require('../models/Membership');
  return Membership.find({ privateLeagueId: leagueId, active: true }).distinct('userId');
};

// סינון משתמשים לשאילתות של שחקנים בליגה (טבלאות, רשימות). בלי סינון -
// כל השחקנים, כמו לפני הליגות. includeBot: McCannkey, אם הליגה מפעילה אותו
const playersFilter = async (req, { base = { role: { $nin: ['admin', 'bot'] } }, includeBot = false } = {}) => {
  if (req.league?.all) return base;
  const ids = await memberIds(req.league?.id);
  if (includeBot && req.league?.id) {
    const PrivateLeague = require('../models/PrivateLeague');
    const lg = await PrivateLeague.findById(req.league.id, 'mccannkey').lean();
    if (lg?.mccannkey) {
      const User = require('../models/User');
      const bot = await User.findOne({ role: 'bot' }, '_id').lean();
      if (bot) ids.push(bot._id);
      return { _id: { $in: ids } };
    }
  }
  return { ...base, _id: { $in: ids } };
};

// האם המשתמש חבר פעיל בליגה (לכתיבה: הימור, תגובה - לפי הליגה של השבוע,
// לא לפי הכותרת)
const isMember = async (userId, leagueId) => {
  if (!userId || !leagueId) return false;
  const Membership = require('../models/Membership');
  return !!(await Membership.exists({ userId, privateLeagueId: leagueId, active: true }));
};

module.exports = { pickLeague, leagueContext, leagueFilter, weekInScope, matchInScope, leagueWeekIds, memberIds, playersFilter, isMember, NOTHING, sameId };
