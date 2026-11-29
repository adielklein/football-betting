const mongoose = require('mongoose');

const monthExclusionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  month: {
    type: Number,
    required: true,
    min: 1,
    max: 12
  },
  season: {
    type: String,
    required: true
  },
  // אותו אדם יכול להשתתף בחודש בליגה אחת ולא בשנייה
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null },
  excludedAt: {
    type: Date,
    default: Date.now
  }
});

// האינדקס הייחודי הישן (בלי ליגה) מוסר בהסבה - services/leagueMigration.js
monthExclusionSchema.index({ userId: 1, month: 1, season: 1, privateLeagueId: 1 }, { unique: true, name: 'user_month_season_league' });
monthExclusionSchema.index({ privateLeagueId: 1, month: 1, season: 1 });

module.exports = mongoose.model('MonthExclusion', monthExclusionSchema);
