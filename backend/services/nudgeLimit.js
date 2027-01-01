// מנהל ליגה שולח תזכורת למי שלא הימר לכל היותר פעם בשעה, מכל הדרכים יחד:
// הכפתור ב"מצב הליגה", רובוגול, והכפתור שבהתראה למנהל. נשמר בליגה ולא בזיכרון,
// כדי שעלייה מחדש של השרת לא תאפס את זה. המנהל הראשי לא מוגבל.
const GAP_MS = 60 * 60 * 1000;

const nextAt = (last, now = Date.now()) => {
  const t = last ? new Date(last).getTime() + GAP_MS : 0;
  return t > now ? new Date(t) : null;
};
const hhmm = (d) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const limitText = (at) => `אפשר לשלוח תזכורת פעם בשעה. השליחה הבאה אפשרית מ-${hhmm(at)}`;

// תופס את השעה לפני השליחה (עדכון אחד אטומי), כדי ששתי לחיצות יחד ישלחו פעם אחת
async function claim(leagueId, now = new Date()) {
  const PrivateLeague = require('../models/PrivateLeague');
  const before = await PrivateLeague.findOneAndUpdate(
    { _id: leagueId, $or: [{ lastNudgeAt: null }, { lastNudgeAt: { $lte: new Date(now.getTime() - GAP_MS) } }] },
    { $set: { lastNudgeAt: now } }, { returnDocument: 'before' }
  ).lean();
  if (before) return { ok: true, release: () => PrivateLeague.updateOne({ _id: leagueId, lastNudgeAt: now }, { $set: { lastNudgeAt: before.lastNudgeAt || null } }) };
  const lg = await PrivateLeague.findById(leagueId, 'lastNudgeAt').lean();
  return { ok: false, nextAt: nextAt(lg?.lastNudgeAt, now.getTime()) || now };
}

module.exports = { GAP_MS, nextAt, limitText, claim };
