const mongoose = require('mongoose');

// 🐞 תקלה אצל משתמשים (services/clientErrors.js): תקלות זהות מקובצות לשורה
// אחת לפי טביעת אצבע. נמחקת לבד 60 יום אחרי הפעם האחרונה שקרתה.
const RETENTION_DAYS = 60;

const clientErrorSchema = new mongoose.Schema({
  fingerprint: { type: String, required: true, unique: true },
  // crash - מסך קרס · error - שגיאת JavaScript · api - בקשה לשרת נכשלה · push - הרשמה להתראות
  kind: { type: String, default: 'error' },
  screen: { type: String, default: '' },
  message: { type: String, default: '' },
  stack: { type: String, default: '' },
  url: { type: String, default: '' },
  count: { type: Number, default: 0 },
  users: [{ userId: mongoose.Schema.Types.ObjectId, name: String, _id: false }],
  userCount: { type: Number, default: 0 },
  devices: [{ label: String, count: Number, _id: false }],
  versions: [{ type: String }],
  firstAt: { type: Date, default: Date.now },
  lastAt: { type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
  // קרתה שוב אחרי שסומנה כמטופלת
  reopenedAt: { type: Date, default: null }
});

clientErrorSchema.index({ lastAt: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 3600 });
clientErrorSchema.index({ resolvedAt: 1, lastAt: -1 });

module.exports = mongoose.model('ClientError', clientErrorSchema);
module.exports.RETENTION_DAYS = RETENTION_DAYS;
