const mongoose = require('mongoose');

// הגדרות מערכת שהמנהל הראשי משנה מהאפליקציה (services/appSettings.js)
const appSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed },
  updatedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AppSetting', appSettingSchema);
