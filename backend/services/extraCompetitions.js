// תחרויות שנוספו אחרי ההקמה. נוצרות לבד בעליית השרת, פעם אחת בלבד: מנהל
// שמוחק או מכבה תחרות לא יקבל אותה בחזרה. אותה רשימה משמשת גם את "סנכרן"
// במסך הניהול (routes/leagues.js).
const none = { espnLeagueCode: null, sofaScoreTournamentId: null, sportsDbLeagueId: null, footballDataCode: null };
const EXTRA = [
  { name: 'הליגה הפורטוגלית', key: 'portuguese', color: '#0a7d4b', type: 'club', region: 'פורטוגל', order: 55, apiFootballId: 94, ...none, scores365CompetitionId: 73 },
  { name: 'הליגה ההולנדית', key: 'dutch', color: '#e8590c', type: 'club', region: 'הולנד', order: 56, apiFootballId: 88, ...none, scores365CompetitionId: 57 }
];

async function addExtraCompetitions({ League = require('../models/League'), marks = require('mongoose').connection.db.collection('migrations') } = {}) {
  const added = [];
  for (const c of EXTRA) {
    const key = `competition:${c.key}`;
    if (await marks.findOne({ key })) continue;
    // כבר קיימת (אולי נוספה ידנית בשם אחר) - לא יוצרים כפולה
    if (!(await League.exists({ $or: [{ key: c.key }, { scores365CompetitionId: c.scores365CompetitionId }] }))) {
      await League.create(c);
      added.push(c.name);
    }
    await marks.updateOne({ key }, { $set: { key, at: new Date() } }, { upsert: true });
  }
  if (added.length) console.log(`⚽ [competitions] נוספו: ${added.join(', ')}`);
  return added;
}

module.exports = { EXTRA, addExtraCompetitions };
