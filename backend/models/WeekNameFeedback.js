const mongoose = require('mongoose');

// מה הוצע ומה המנהל בחר בפועל, לכל שבוע שנפתח. ממנו כל ליגה לומדת:
// איזה מקור (כללים / AI) המנהל שלה בוחר יותר, ואילו הצעות הוא תיקן
// ואיך - והתיקונים נשלחים ל-AI כדוגמאות בפעם הבאה
const weekNameFeedbackSchema = new mongoose.Schema({
  leagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null },
  weekId: { type: mongoose.Schema.Types.ObjectId, ref: 'Week' },
  from: String,
  to: String,
  dayKind: String,
  suggested: { type: [{ name: String, source: String, _id: false }], default: [] },
  chosen: { type: String, required: true },
  // המקום של השם שנבחר ברשימה (0 = הראשונה), -1 = המנהל כתב שם משלו
  pickedIndex: { type: Number, default: -1 },
  pickedSource: { type: String, enum: ['rules', 'ai', 'own'], default: 'own' },
  createdAt: { type: Date, default: Date.now }
});
weekNameFeedbackSchema.index({ leagueId: 1, createdAt: -1 });

module.exports = mongoose.model('WeekNameFeedback', weekNameFeedbackSchema);
