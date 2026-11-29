const mongoose = require('mongoose');

// תמונת ליגה פרטית - מוקטנת בטלפון ל-256×256 לפני ההעלאה (עד 100KB). במסד
// ולא בשירות חיצוני, כדי שלא תיעלם יום אחד
const leagueImageSchema = new mongoose.Schema({
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', required: true, unique: true },
  mime: { type: String, required: true },
  data: { type: Buffer, required: true },
  updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('LeagueImage', leagueImageSchema);
