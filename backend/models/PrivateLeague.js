const mongoose = require('mongoose');

// ליגה פרטית: חבורה סגורה שמהמרת יחד. הכל מופרד לפיה - שבועות (ואיתם
// משחקים, הימורים וניקוד), משתתפים חודשיים, הודעות ויומנים. מי חבר ובאיזה
// תפקיד - models/Membership.js. שם המודל באנגלית PrivateLeague כדי לא
// להתבלבל עם League, שהיא ליגת כדורגל (פרמייר ליג וכו').
const privateLeagueSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 40 },
  // בלי תמונה: אימוג'י על רקע צבע
  emoji: { type: String, default: '⚽', maxlength: 8 },
  color: { type: String, default: '#1f8a4c', match: /^#[0-9A-Fa-f]{6}$/ },
  // התמונה עצמה ב-LeagueImage (כדי שרשימת ליגות לא תסחב אותה). המספר
  // משתנה בכל העלאה, ונכנס לכתובת - כך הדפדפן לא מציג תמונה ישנה מהמטמון
  imageVersion: { type: Number, default: 0 },
  // הליגה המקורית - כל מה שהיה במערכת לפני הליגות הפרטיות
  isMain: { type: Boolean, default: false },
  // McCannkey 🐒 מהמר בליגה ומופיע בטבלה שלה
  mccannkey: { type: Boolean, default: false },
  // משחק שהגיע להארכה: '90' - הניקוד לפי 90 הדקות (כולל תוספת הזמן), 'full' -
  // לפי התוצאה בסוף ההארכה (פנדלים לא נספרים)
  scoringMode: { type: String, enum: ['90', 'full'], default: '90' },
  // כללים מיוחדים (services/leagueRules.js): משחק בוסט, ובול במשחק שערים.
  // כבויים כברירת מחדל, וחלים מרגע שמדליקים אותם
  rules: {
    boost: { enabled: { type: Boolean, default: false }, multiplier: { type: Number, default: 2 } },
    bigExact: { enabled: { type: Boolean, default: false }, minGoals: { type: Number, default: 5 }, points: { type: Number, default: 4 } },
    // 🐺 נגד הזרם: היחיד שהימר על ניצחון של קבוצה כשכל השאר הימרו נגדה, וצדק
    contrarian: { enabled: { type: Boolean, default: false }, points: { type: Number, default: 1 } },
    // ⏳ הימור הארכה: מי שהימר תיקו במשחק נוקאאוט מנחש גם את סוף ההארכה
    extraTime: { enabled: { type: Boolean, default: false }, points: { type: Number, default: 1 } }
  },
  // הצטרפות בקישור הזמנה. קוד חדש מבטל את הקודם
  inviteCode: { type: String, default: null },
  inviteOpen: { type: Boolean, default: true },
  // תשלום חודשי: קישור לקבוצת הביט של הליגה (routes/payments.js). ריק = אין
  payLink: { type: String, default: '' },
  // תזכורת תשלום אוטומטית למי שלא שילם (services/payReminder.js)
  payReminder: {
    enabled: { type: Boolean, default: false },
    daysBefore: { type: Number, default: 3 },
    hour: { type: Number, default: 20 },
    text: { type: String, default: 'random' },
    customTitle: { type: String, default: '', maxlength: 60 },
    customBody: { type: String, default: '', maxlength: 160 },
    lastSentMonth: { type: String, default: null }
  },
  // מתי מנהל הליגה שלח תזכורת למי שלא הימר (services/nudgeLimit.js)
  lastNudgeAt: { type: Date, default: null },
  active: { type: Boolean, default: true },
  // מחיקה רכה: הליגה נעלמת מיד לכולם, ונמחקת סופית ב-purgeAt. purgeAt=null
  // אחרי מחיקה = לא נמחקת סופית בלי אישור של המנהל הראשי (services/leagueDelete.js)
  deletedAt: { type: Date, default: null },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  purgeAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdAt: { type: Date, default: Date.now }
});

privateLeagueSchema.index({ inviteCode: 1 }, { unique: true, partialFilterExpression: { inviteCode: { $type: 'string' } } });

module.exports = mongoose.model('PrivateLeague', privateLeagueSchema);
