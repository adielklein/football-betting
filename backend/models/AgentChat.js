const mongoose = require('mongoose');

// שיחה עם רובוגול (routes/agent.js): נשמרת ליומן של המנהל הראשי, וכדי
// שהמשתמש יוכל להמשיך שיחה אחרונה. בהצעות נשמר רק התיאור והמצב שלהן -
// לא הבקשות לשרת, כך ששיחה ישנה לא מבצעת כלום.
const actionSchema = new mongoose.Schema({
  key: String,
  type: String,
  title: String,
  detail: String,
  image: String,     // תמונה שצורפה להודעה (כתובת)
  danger: Boolean,
  hasSteps: Boolean,
  askImage: Boolean, // פוש בלי תמונה - הצעה להוסיף
  state: String,     // pending | done | error | rejected | note
  error: String
}, { _id: false });

const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'model'] },
  text: String,
  voice: Boolean,    // הודעה קולית (text = מה ששמע)
  image: Boolean,    // צורף צילום מסך
  actions: [actionSchema],
  charts: [mongoose.Schema.Types.Mixed], // גרפים/טבלאות שרובוגול הציג
  steps: [String],   // מה רובוגול עשה וחשב בדרך לתשובה (💭 = מחשבה)
  thinkMs: Number,   // כמה זמן חשב
  model: String,
  at: { type: Date, default: Date.now }
}, { _id: false });

const agentChatSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userName: String,
  role: String,      // admin | manager
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', index: true },
  leagueName: String,
  title: String,
  messages: [messageSchema],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now, index: true }
});
agentChatSchema.index({ userId: 1, privateLeagueId: 1, updatedAt: -1 });

module.exports = mongoose.model('AgentChat', agentChatSchema);
