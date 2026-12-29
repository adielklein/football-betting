const mongoose = require('mongoose');

// השערים של משחק אמיתי, לשידור החוזר (services/goalReplays.js). לפי מזהה המשחק
// ב-365 ולא לפי משחק אצלנו: אותו משחק יכול להיות בכמה שבועות ובכמה ליגות.
const goalReplaySchema = new mongoose.Schema({
  gameId: { type: String, required: true, unique: true },
  v: Number,          // גרסת החישוב - כשהיא משתנה מחשבים מחדש
  home: String,       // שמות הבית והחוץ אצל 365, כדי לדעת אם אצלנו הסדר הפוך
  away: String,
  venue: String,
  goals: [mongoose.Schema.Types.Mixed],
  final: { type: Boolean, default: false }, // המשחק נגמר וכל המיקומים הגיעו
  at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('GoalReplay', goalReplaySchema);
