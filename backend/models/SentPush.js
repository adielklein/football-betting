const mongoose = require('mongoose');

// הודעות שמנהל שלח (לכולם, לנבחרים, תזכורת למי שלא הימר, הפעלת שבוע) -
// למסך "הודעות שנשלחו": לכמה הגיעה וכמה לחצו (services/pushTracking.js).
// נמחק אחרי 90 יום
const sentPushSchema = new mongoose.Schema({
  kind: { type: String, required: true }, // broadcast | selective | nudge | week | pay
  title: { type: String, default: '' },
  body: { type: String, default: '' },
  // null - נשלחה לכל הליגות
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null, index: true },
  weekId: { type: mongoose.Schema.Types.ObjectId, ref: 'Week' },
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  sentByName: { type: String, default: '' },
  // מי שההודעה הגיעה לפחות למכשיר אחד שלו
  reached: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  devices: { type: Number, default: 0 },
  // מי שהמכשיר שלו אישר שההתראה הגיעה אליו בפועל (לא רק ששירות הדחיפה קיבל)
  delivered: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  // נשלחה אחרי שהוספנו את אישורי ההגעה - רק בהן delivered אומר משהו
  receipts: { type: Boolean, default: false },
  clicks: [{ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now }, _id: false }],
  createdAt: { type: Date, default: Date.now }
});

sentPushSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

module.exports = mongoose.model('SentPush', sentPushSchema);
