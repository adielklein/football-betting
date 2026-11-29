const mongoose = require('mongoose');

// יומן פעילות שחקנים: מה כל שחקן עשה ומתי (services/activityLog.js).
// נמחק אוטומטית אחרי 90 יום (אינדקס TTL של Mongo), כדי שלא יתנפח
const RETENTION_DAYS = 90;

const activityLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  // app_open, login, bet_new, bet_change, bet_blocked, reaction_add,
  // reaction_remove, story_view, wrapped_view
  action: { type: String, required: true },
  details: { type: String },
  matchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Match' },
  weekId: { type: mongoose.Schema.Types.ObjectId, ref: 'Week' },
  meta: { type: mongoose.Schema.Types.Mixed },
  // הליגה הפרטית (models/PrivateLeague.js)
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null, index: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

activityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 3600 });
activityLogSchema.index({ userId: 1, createdAt: -1 });
activityLogSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
module.exports.RETENTION_DAYS = RETENTION_DAYS;
