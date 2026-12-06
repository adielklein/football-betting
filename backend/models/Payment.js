const mongoose = require('mongoose');

// תשלום חודשי בליגה פרטית. אין חיבור לשום מערכת כספים: התשלום עצמו בביט
// (הקישור של הליגה - PrivateLeague.payLink). כאן רק הסטטוס:
//   pending - השחקן לחץ "שילמתי" ומחכה לאישור מנהל הליגה
//   paid    - מנהל הליגה אישר (אחרי שראה בקבוצת הביט), או סימן בעצמו
// אין רשומה = לא שולם. חודש חדש = רשומה חדשה, אז הכל מתאפס לבד.
const paymentSchema = new mongoose.Schema({
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ }, // שעון ישראל, YYYY-MM
  status: { type: String, enum: ['pending', 'paid'], required: true },
  reportedAt: { type: Date, default: null },
  confirmedAt: { type: Date, default: null },
  confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
});

paymentSchema.index({ privateLeagueId: 1, userId: 1, month: 1 }, { unique: true });
paymentSchema.index({ privateLeagueId: 1, month: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
