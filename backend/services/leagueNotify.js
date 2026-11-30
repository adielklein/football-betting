// התראות בעולם של כמה ליגות פרטיות.
//
// מי שחבר ביותר מליגה אחת צריך לדעת על איזו ליגה ההתראה ("ליגת החברים ·
// ⏰ 2 משחקים בלי הימור"). מי שחבר בליגה אחת בלבד - בלי תוספת, כמו היום.
const mongoose = require('mongoose');

// כותרת עם שם הליגה, למי שצריך
const prefixed = (leagueName, title) => (leagueName ? `${leagueName} · ${title}` : title);

// מחלק משתמשים: מי בכמה ליגות (צריך שם ליגה בכותרת) ומי באחת
const splitMultiLeague = async (userIds) => {
  const ids = (userIds || []).map((x) => new mongoose.Types.ObjectId(String(x)));
  if (!ids.length) return { multi: new Set(), single: new Set() };
  const Membership = require('../models/Membership');
  const counts = await Membership.aggregate([
    { $match: { userId: { $in: ids }, active: true } },
    { $group: { _id: '$userId', n: { $sum: 1 } } }
  ]);
  const multi = new Set(counts.filter((c) => c.n > 1).map((c) => String(c._id)));
  const single = new Set(ids.map(String).filter((id) => !multi.has(id)));
  return { multi, single };
};

const leagueName = async (leagueId) => {
  if (!leagueId) return null;
  const PrivateLeague = require('../models/PrivateLeague');
  const lg = await PrivateLeague.findById(leagueId, 'name isMain').lean();
  // הליגה הראשית - בלי תוספת, כמו שההתראות נראו תמיד. רק ליגות אחרות מסומנות
  if (!lg || lg.isMain) return null;
  return lg.name || null;
};

// שולח לקבוצת משתמשים של ליגה אחת. למי שבכמה ליגות - עם שם הליגה בכותרת
const sendToLeagueUsers = async (leagueId, userIds, title, body, data = {}, imageUrl = null) => {
  const { sendNotificationToUsers } = require('./pushNotifications');
  const { multi, single } = await splitMultiLeague(userIds);
  const results = [];
  if (single.size) results.push(await sendNotificationToUsers([...single], title, body, data, imageUrl));
  if (multi.size) results.push(await sendNotificationToUsers([...multi], prefixed(await leagueName(leagueId), title), body, data, imageUrl));
  return results;
};

module.exports = { prefixed, splitMultiLeague, leagueName, sendToLeagueUsers };
