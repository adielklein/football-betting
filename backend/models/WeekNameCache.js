const mongoose = require('mongoose');

// הצעות לשם שבוע שהוכנו מראש (services/weekNameService.js): העובדות של
// החלון (מה משוחק - משותף לכל הליגות, leagueId=null) וניסוחי ה-AI לכל ליגה.
// מתחדש כל לילה ב-00:05, ואחרי כל שבוע שנפתח בליגה
const weekNameCacheSchema = new mongoose.Schema({
  leagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null },
  from: { type: String, required: true },
  to: { type: String, required: true },
  facts: { type: mongoose.Schema.Types.Mixed },
  ai: { type: [{ name: String, why: String, _id: false }], default: undefined },
  aiStatus: { type: String },
  createdAt: { type: Date, default: Date.now }
});
weekNameCacheSchema.index({ leagueId: 1, from: 1, to: 1 }, { unique: true });
// לא צריך לשמור יותר משלושה ימים
weekNameCacheSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3 * 24 * 3600 });

module.exports = mongoose.model('WeekNameCache', weekNameCacheSchema);
