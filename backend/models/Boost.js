const mongoose = require('mongoose');

// 🚀 משחק הבוסט של שחקן בשבוע (כלל ליגה, services/leagueRules.js). נפרד
// מההימור, כדי שאפשר יהיה לבחור בוסט גם על משחק שעוד לא הימרו עליו
const boostSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  weekId: { type: mongoose.Schema.Types.ObjectId, ref: 'Week', required: true },
  matchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Match', required: true },
  updatedAt: { type: Date, default: Date.now }
});
boostSchema.index({ userId: 1, weekId: 1 }, { unique: true });
boostSchema.index({ weekId: 1 });

module.exports = mongoose.model('Boost', boostSchema);
