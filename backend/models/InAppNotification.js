const mongoose = require('mongoose');

const inAppNotificationSchema = new mongoose.Schema({
  title: { type: String, required: true },
  body: { type: String, required: true },
  imageUrl: { type: String },
  // הליגה הפרטית (models/PrivateLeague.js)
  privateLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null, index: true },
  // התראה אישית: רק הנמענים רואים אותה באפליקציה. ריק / חסר = כולם
  recipients: { type: [mongoose.Schema.Types.ObjectId], ref: 'User', default: undefined },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('InAppNotification', inAppNotificationSchema);
