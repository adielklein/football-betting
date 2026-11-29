const mongoose = require('mongoose');

// חברות של משתמש בליגה פרטית. משתמש יכול להיות בכמה ליגות, ובכל אחת
// בתפקיד אחר: מנהל בליגה אחת ושחקן רגיל בשנייה.
//
// מי שהוצא מליגה לא נמחק (active=false): ההימורים והניקוד שלו נשארים
// בהיסטוריה של הליגה, והוא פשוט לא רואה אותה יותר.
const membershipSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', required: true },
  role: { type: String, enum: ['player', 'manager'], default: 'player' },
  active: { type: Boolean, default: true },
  joinedAt: { type: Date, default: Date.now },
  removedAt: { type: Date, default: null }
});

membershipSchema.index({ userId: 1, privateLeagueId: 1 }, { unique: true });
membershipSchema.index({ privateLeagueId: 1, active: 1 });

module.exports = mongoose.model('Membership', membershipSchema);
