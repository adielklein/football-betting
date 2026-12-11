const mongoose = require('mongoose');

// כמה כל שחקן ראה מסיפור השבוע / מהסיכום החודשי או העונתי.
// שורה אחת לשחקן לכל סיכום: עד איזה מסך הגיע, מתוך כמה, וכמה פעמים פתח.
// ref: לסיפור שבוע - מזהה השבוע; לסיכום - "עונה:חודש" או "עונה:season"
const storyViewSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, enum: ['story', 'wrapped'], required: true },
  ref: { type: String, required: true },
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null },
  total: { type: Number, default: 0 },
  maxSeen: { type: Number, default: 0 },
  views: { type: Number, default: 0 },
  firstAt: { type: Date, default: Date.now },
  lastAt: { type: Date, default: Date.now }
});

storyViewSchema.index({ kind: 1, ref: 1, privateLeagueId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.models.StoryView || mongoose.model('StoryView', storyViewSchema);
