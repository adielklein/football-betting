const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  password: {
    type: String,
    required: true
  },

  // גרסת טוקני ההתחברות. העלאה שלה (בהחלפת סיסמה) מנתקת את כל המכשירים
  // שהתחברו עם הסיסמה הקודמת
  tokenVersion: { type: Number, default: 0 },

  // חשבונות מקושרים (למשל אדמין + חשבון שחקן של אותו אדם): מעבר בלחיצה בלי
  // סיסמה. הקישור דורש את הסיסמה של החשבון השני ונשמר בשני הצדדים
  // הדמות שהשחקן בחר (מזהה מתוך frontend/src/avatars.js). ריק = האות הראשונה
  avatar: { type: String, default: '' },

  // מה המשתמש אמר לרובוגול שמעניין אותו (קבוצות ותחרויות) - לשאלות כמו
  // "איזה משחקים מעניינים יש השבוע" (services/matchInterest.js)
  matchPrefs: {
    like: { type: [String], default: undefined },
    dislike: { type: [String], default: undefined }
  },

  linkedAccounts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

  // עותק קריא של הסיסמה, כדי שמנהל יוכל לעזור למי ששכח.
  //
  // זו החלשה מודעת: bcrypt הוא חד-כיווני בדיוק כדי שדליפת מסד לא תחשוף
  // סיסמאות, והשדה הזה מבטל את ההגנה הזו. לכן select: false - הוא לא
  // נשלף באף שאילתה רגילה, אלא רק בבקשה ייעודית של מנהל, וכל צפייה בו
  // נרשמת ביומן הפעולות.
  passwordPlain: {
    type: String,
    select: false,
    default: null
  },

  name: {
    type: String,
    required: true
  },

  // שם נעול - רק מנהל יכול לשנות אותו. לשימוש כשמישהו משנה את השם שלו
  // לדברים שלא צריך, או כששם מסוים חשוב לקבוצה
  nameLocked: {
    type: Boolean,
    default: false
  },

  // המסך שנפתח בכניסה לאפליקציה. נשמר למשתמש ולא למכשיר, כדי שיהיה
  // זהה בטלפון ובמחשב
  defaultTab: {
    type: String,
    default: 'betting'
  },
  // "נתונים מורחבים" בחלון הנתונים: פצועים, הרכבים, שחקני מפתח, הצבעת הקהל,
  // טרנדים, שופט ואצטדיון. כבוי כברירת מחדל
  extendedStats: {
    type: Boolean,
    default: false
  },
  // רשאי לפתוח ליגות פרטיות כשההגדרה היא "משתמשים מסוימים" (services/appSettings.js)
  canCreateLeagues: { type: Boolean, default: false },
  // הליגה הפרטית האחרונה שבחר - נפתחת כברירת מחדל (services/leagueScope.js)
  lastLeagueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PrivateLeague', default: null },
  role: {
    type: String,
    enum: ['admin', 'player', 'bot'], // bot = McCannkey (services/mccannkey.js)
    default: 'player'
  },
  theme: {
    type: String,
    default: 'default'
  },
  pushSettings: {
    enabled: { 
      type: Boolean, 
      default: false 
    },
    // 🔧 תמיכה בשני המבנים:
    subscription: {  // ישן - למשתמשים שעדיין לא עברו migration
      type: Object 
    },
    subscriptions: [{  // חדש - תמיכה במספר מכשירים
      type: Object 
    }],
    hoursBeforeLock: { 
      type: Number, 
      default: 2 
    },
    soundEnabled: {
      type: Boolean,
      default: true
    },
    exactScoreAlerts: {
      type: Boolean,
      default: true
    },

    // התראות אירועים במשחק חי. כולן כבויות כברירת מחדל ונדלקות רק בבחירה
    // מפורשת של המשתמש - אלה ההתראות התכופות ביותר במערכת, ושער אחד
    // בשבוע עמוס יכול להגיע לעשרות הודעות
    goalAlerts: {
      type: Boolean,
      default: false
    },
    redCardAlerts: {
      type: Boolean,
      default: false
    },
    matchStartAlerts: {
      type: Boolean,
      default: false
    },
    matchEndAlerts: {
      type: Boolean,
      default: false
    },
    // דרמה בדקה ה-90: גול מאוחר שהציל או שבר את ההימור (services/lateDrama).
    // חייב להיות בתוך pushSettings - מחוץ לו מונגוס מוחק את השדה בשמירה בשקט
    lateDramaAlerts: {
      type: Boolean,
      default: false
    },
    // למנהלים (ראשי ומנהלי ליגות): "X שחקנים עוד לא הימרו" לפני נעילה, כמה
    // שעות לפני, ו"כל השחקנים הימרו" (services/managerAlert)
    managerAlerts: { type: Boolean, default: true },
    managerAlertHours: { type: Number, default: 3 },
    managerAllBetAlert: { type: Boolean, default: false },
    // המכשיר האחרון התנתק (שירות הדחיפה ענה 404/410) - מתי ובפעם כמה.
    // למסך הניהול ולהתראה למנהל (services/pushLost.js)
    lostAt: { type: Date, default: null },
    lostCount: { type: Number, default: 0 },
    // כתובות דחיפה שמתו לאחרונה (עד 5) - כדי שכשהדפדפן מודיע על כתובת חדשה
    // (services/pushResubscribe.js) עוד אפשר לדעת של מי היא
    goneEndpoints: { type: [{ _id: false, endpoint: String, at: Date, userAgent: String, model: String }], default: [] },
    // התראה אחרונה שהמכשיר אישר שקיבל (ה-service worker מדווח)
    lastDeliveredAt: { type: Date, default: null }
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('User', userSchema);