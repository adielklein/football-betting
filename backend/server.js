// ראשון: כל שורה שהשרת כותב נשמרת גם בזיכרון, למסך "לוגים" של האדמין
require('./services/logBuffer').install();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const notificationRoutes = require('./routes/notifications');
require('dotenv').config();
const { blockViewOnly, authenticate, requireAdmin, requireUser, INTERNAL_TOKEN } = require('./middleware/requireAdmin');

const app = express();
app.disable('x-powered-by');
const { blockOperators, securityHeaders, bodyParser } = require('./services/requestGuard');
const { replacer, hideInternals, notFound, onError } = require('./services/safeResponse');
app.set('json replacer', replacer);

const { IS_STAGING } = require('./services/environment');

// CORS Configuration
// שרת הניסוי מקבל בקשות רק מאתר הניסוי, והשרת האמיתי רק מהאתרים האמיתיים -
// כך אתר הניסוי לא יכול בטעות לכתוב לנתונים האמיתיים
app.use(cors({
  origin: IS_STAGING
    ? ['https://football-betting-staging.onrender.com', 'http://localhost:3000']
    : [
        'https://football-betting-frontend.onrender.com',
        'https://football-betting-app.onrender.com'
      ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-User-Id', 'X-Internal-Token', 'X-League'],
  // טוקן מחודש, וסיבת 401 - הלקוח צריך לקרוא את שתיהן
  exposedHeaders: ['X-Auth-Token', 'X-Auth-Status', 'X-View-Only']
}));

app.use(securityHeaders);
// מי מבקש - לפי טוקן חתום בלבד. לפני כל הנתיבים, כדי שכולם יראו את אותה זהות
app.use(authenticate);
app.use(hideInternals);
app.use(require('./services/rateLimit').globalLimit);
app.use(bodyParser(express));
app.use(blockOperators);
app.use(blockViewOnly);
// באיזו ליגה פרטית הבקשה, וכל קריאת נתונים מסוננת לפיה (services/leagueScope)
app.use(require('./services/leagueScope').leagueContext);
app.use('/api/notifications', notificationRoutes);

// חיבור למונגו
const connectMongoDB = async () => {
  try {
    console.log('🔄 Connecting to MongoDB...');
    console.log('MongoDB URI:', process.env.MONGODB_URI ? 'SET' : 'NOT SET');
    
    if (!process.env.MONGODB_URI) {
      console.error('❌ MONGODB_URI is not set in environment variables!');
      return;
    }
    
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB successfully!');

    // סביבת ניסוי: העתקת הנתונים מהמסד האמיתי (ראה services/stagingSeed)
    if (IS_STAGING) {
      console.log('🧪 סביבת ניסוי (APP_ENV=staging)');
      const { seedStagingFromProduction } = require('./services/stagingSeed');
      const r = await seedStagingFromProduction({
        mongoose,
        sourceUri: process.env.SEED_FROM_MONGODB_URI,
        targetUri: process.env.MONGODB_URI,
        version: process.env.STAGING_SEED_VERSION || '1'
      }).catch((e) => ({ error: e.message }));
      console.log('🧪 [SEED]', JSON.stringify(r));
    }
    
    const User = require('./models/User');
    const userCount = await User.countDocuments();
    console.log(`👥 Found ${userCount} users in database`);

    // McCannkey 🐒 - השחקן הממוחשב (services/mccannkey.js). אחרי ה-seed,
    // כדי שהעתקה מחדש בסביבת הניסוי לא תמחק אותו
    // ליגות פרטיות: כל מה שקיים עובר ל"ליגה הראשית" (services/leagueMigration)
    await require('./services/leagueMigration').runLeagueMigration().catch((e) => console.error('❌ [leagues] הסבה:', e.message));
    // התראה אישית מ-7.12 שנשמרה בלי נמענים והוצגה לכולם (services/inAppRepair)
    await require('./services/inAppRepair').repairPersonalNotifications().catch((e) => console.error('❌ [in-app] תיקון:', e.message));

    // תחרויות שנוספו אחרי ההקמה (services/extraCompetitions)
    await require('./services/extraCompetitions').addExtraCompetitions().catch((e) => console.error('❌ [competitions]', e.message));
    // כל התחרויות הישראליות שיש ב-365 (services/israeliCompetitions). ברקע, כי זה תלוי ב-365
    setTimeout(() => require('./services/israeliCompetitions').addIsraeliCompetitions().catch((e) => console.error('❌ [competitions] ישראל:', e.message)), 20000);
    // סיסמאות קריאות שנשמרו בעבר נמחקות (services/passwordPurge)
    await require('./services/passwordPurge').purgePlainPasswords().catch((e) => console.error('❌ [passwords] מחיקה:', e.message));

    const mccannkey = require('./services/mccannkey');
    await mccannkey.ensureBot().catch((e) => console.error('❌ [mccannkey] ensureBot:', e.message));
    setTimeout(() => mccannkey.runMcCannkey().catch((e) => console.error('❌ [mccannkey]', e.message)), 30000);

    // נתוני 365 שנשמרו במסד לפני שהיה להם תאריך מחיקה (services/persistedCache)
    require('./services/persistedCache').backfillExpiry();
    
  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
  }
};

connectMongoDB();

// Routes
const authRoutes = require('./routes/auth');
const weeksRoutes = require('./routes/weeks');
const matchesRoutes = require('./routes/matches');
const betsRoutes = require('./routes/bets');
const scoresRoutes = require('./routes/scores');
const leaguesRoutes = require('./routes/leagues');
const uploadRouter = require('./routes/upload');
const statsRoutes = require('./routes/stats');
const exclusionsRoutes = require('./routes/exclusions');
const externalRoutes = require('./routes/external');

app.use('/api/upload', uploadRouter);
app.use('/api/stats', statsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/weeks', weeksRoutes);
app.use('/api/matches', matchesRoutes);
app.use('/api/bets', betsRoutes);
// 🗂️ יומן פעילות שחקנים
app.use('/api/activity', require('./routes/activity'));
// 🏟️ ליגות פרטיות
app.use('/api/private-leagues', require('./routes/privateLeagues'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/scores', scoresRoutes);
app.use('/api/leagues', leaguesRoutes);
app.use('/api/exclusions', exclusionsRoutes);
app.use('/api/external', externalRoutes);
// סמלים לתלת-ממד: מעבר עם CORS מאתרים מרשימה סגורה
app.use('/api/image-proxy', require('./routes/imageProxy'));
// 📋 מסך "היום" ומצב שבוע - למנהלים בלבד
app.use('/api/admin', require('./routes/admin'));
// 🤖 גולי-בוט - סוכן AI למנהלים (routes/agent.js)
app.use('/api/agent', require('./routes/agent'));
// קריאת נתוני משחק לפיתוח - סביבת ניסוי בלבד, עם מפתח (routes/devExport.js)
if (require('./services/environment').IS_STAGING) app.use('/api/dev', require('./routes/devExport').router);

// Audit log endpoint - רק לאדמין הראשי
// 📜 לוגים: השורות האחרונות שהשרת כתב, ומצב החיבור ל-365
app.get('/api/logs', requireAdmin, (req, res) => {
  const logBuffer = require('./services/logBuffer');
  const providerHealth = require('./services/providerHealth');
  const liveScores = require('./services/liveScores');
  const { level, q, limit } = req.query;
  res.json({
    ...logBuffer.read({ level, q, limit }),
    providers: providerHealth.snapshot(),
    liveBackoff: liveScores.backoffStatus(),
    now: new Date()
  });
});

// 💥 תקלה במסך אצל משתמש (ErrorBoundary). נכתבת ללוג, כדי שתופיע בלשונית
// "לוגים" - למכשירים של השחקנים אין לנו גישה. מוגבל: עד 10 לדקה למשתמש
const clientErrorBudget = new Map();
app.post('/api/logs/client', requireUser, (req, res) => {
  const uid = String(req.authUser?._id || 'internal');
  const now = Date.now();
  const b = clientErrorBudget.get(uid);
  const budget = b && now - b.at < 60000 ? b : { at: now, n: 0 };
  budget.n += 1;
  clientErrorBudget.set(uid, budget);
  if (budget.n > 10) return res.status(429).json({ message: 'יותר מדי דיווחים' });
  const { screen, message, stack, url } = req.body || {};
  const clip = (v, n) => String(v || '').slice(0, n);
  console.error(`💥 [UI] ${req.authUser?.name || '?'} · ${clip(screen, 60)} · ${clip(url, screen === 'push-subscribe' ? 400 : 80)}: ${clip(message, 300)}${stack ? `\n${clip(stack, 600)}` : ''}`);
  // 🐞 נשמר גם במסד, מקובץ, ללשונית "תקלות" (services/clientErrors.js)
  require('./services/clientErrors').record(req.body || {}, req.authUser, { ua: req.headers['user-agent'] })
    .catch((e) => console.warn('🐞 [errors] שמירה נכשלה:', e.message));
  res.json({ ok: true });
});

// 🐞 תקלות אצל משתמשים - למנהל הראשי. status: open (ברירת מחדל) / resolved / all
app.get('/api/logs/client-errors', requireAdmin, async (req, res) => {
  try {
    const ClientError = require('./models/ClientError');
    const { titleOf } = require('./services/clientErrors');
    const status = req.query.status || 'open';
    const q = status === 'open' ? { resolvedAt: null } : status === 'resolved' ? { resolvedAt: { $ne: null } } : {};
    const [list, open] = await Promise.all([
      ClientError.find(q).sort({ lastAt: -1 }).limit(100).lean(),
      ClientError.countDocuments({ resolvedAt: null })
    ]);
    res.json({ open, items: list.map((e) => ({ ...e, title: titleOf(e) })) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/logs/client-errors/:id/resolve', requireAdmin, async (req, res) => {
  try {
    const ClientError = require('./models/ClientError');
    const resolved = req.body?.resolved !== false;
    await ClientError.updateOne({ _id: req.params.id }, { $set: { resolvedAt: resolved ? new Date() : null } });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// בדיקה יזומה: קריאה אחת ל-365 עכשיו, והתשובה כפי שהיא
app.post('/api/logs/probe-365', requireAdmin, async (req, res) => {
  const liveScores = require('./services/liveScores');
  const result = await liveScores.probe();
  if (result.ok) console.log(`🩺 [365] בדיקה יזומה: תקין (${result.games} משחקים, ${result.ms}ms)`);
  else console.warn(`🩺 [365] בדיקה יזומה: נכשל - ${result.message}`);
  res.json(result);
});

app.get('/api/audit', requireAdmin, async (req, res) => {
  try {
    const AuditLog = require('./models/AuditLog');
    const limit = parseInt(req.query.limit) || 500;
    // הליגה שנבחרה בפאנל (ואחרת - כל הליגות)
    const query = req.league?.all ? {} : { privateLeagueId: req.league?.id };
    if (req.query.from) {
      query.createdAt = { $gte: new Date(req.query.from) };
    }
    if (req.query.to) {
      query.createdAt = { ...query.createdAt, $lte: new Date(req.query.to + 'T23:59:59.999Z') };
    }
    const logs = await AuditLog.find(query)
      .sort({ createdAt: -1 })
      .limit(limit);
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// איזו גרסה רצה כאן. Render מזריק את משתני הגיט לבד בכל דיפלוי, ולכן
// אין מה לתחזק - התשובה נכונה מעצמה. הנקודה פתוחה בלי אימות בכוונה:
// הריפו ציבורי, ה-SHA לא חושף דבר, וכל הערך שלה הוא בזמינות המיידית.
app.get('/api/version', (req, res) => {
  const uptimeSeconds = Math.round(process.uptime());
  const commit = process.env.RENDER_GIT_COMMIT || null;
  res.json({
    service: process.env.RENDER_SERVICE_NAME || 'local',
    commit,
    shortCommit: commit ? commit.slice(0, 7) : null,
    branch: process.env.RENDER_GIT_BRANCH || null,
    startedAt: new Date(Date.now() - uptimeSeconds * 1000).toISOString(),
    uptimeSeconds
  });
});

// Debug endpoint
app.get('/api/debug', requireAdmin, async (req, res) => {
  try {
    const stats = {
      users: 0,
      weeks: 0,
      matches: 0,
      bets: 0,
      scores: 0,
      leagues: 0,
      mongoConnection: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected',
      mongoHost: mongoose.connection.host || 'Unknown'
    };
    
    try {
      const User = require('./models/User');
      const Week = require('./models/Week');
      const Match = require('./models/Match');
      const Bet = require('./models/Bet');
      const Score = require('./models/Score');
      const League = require('./models/League');
      
      stats.users = await User.countDocuments();
      stats.weeks = await Week.countDocuments();
      stats.matches = await Match.countDocuments();
      stats.bets = await Bet.countDocuments();
      stats.scores = await Score.countDocuments();
      stats.leagues = await League.countDocuments();
    } catch (error) {
      console.log('Some models not found, this is normal');
    }
    
    res.json({
      status: 'OK',
      timestamp: new Date(),
      database: stats,
      environment: process.env.NODE_ENV || 'development',
      authSystem: 'Username/Password (No OAuth)'
    });
  } catch (error) {
    res.status(500).json({
      status: 'ERROR',
      error: error.message,
      timestamp: new Date()
    });
  }
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({ 
    message: 'Football Betting API - Username/Password Authentication',
    status: 'Running',
    environment: process.env.NODE_ENV || 'development',
    authSystem: 'Username/Password',
    endpoints: {
      debug: '/api/debug',
      auth: '/api/auth/*',
      weeks: '/api/weeks/*',
      matches: '/api/matches/*',
      bets: '/api/bets/*',
      scores: '/api/scores/*',
      leagues: '/api/leagues/*'
    }
  });
});

// 🕐 Cron - סנכרון תוצאות אוטומטי כל שעה
// סורק רק שבועות שבאמת יכול להיות בהם משהו לעדכן. בעבר זה סרק כל שבוע לא
// נעול (עשרות שבועות ישנים שכבר מזמן סגורים) והפציץ את 365 בקריאות מיותרות.
const cron = require('node-cron');
const Week = require('./models/Week');
const Match = require('./models/Match');

const RECENT_DAYS = 14;

const findWeeksToSync = async () => {
  const now = new Date();
  const recentFrom = new Date(now.getTime() - RECENT_DAYS * 24 * 60 * 60 * 1000);

  const [recentIds, pendingIds] = await Promise.all([
    // משחקים שהתחילו לאחרונה - התוצאות הטריות וגם תיקונים מאוחרים
    Match.find({ fullDate: { $gte: recentFrom, $lte: now } }).distinct('weekId'),
    // משחקים שכבר התחילו ועדיין אין להם תוצאה - נדחים או כאלה שלא נתפסו
    Match.find({ fullDate: { $lt: now }, 'result.team1Goals': { $exists: false } }).distinct('weekId')
  ]);

  const candidateIds = [...new Set([...recentIds, ...pendingIds].map(String))];
  if (candidateIds.length === 0) return [];
  // בכוונה בלי סינון לפי locked: הנעילה נסגרת בבעיטת הפתיחה, בדיוק כשהתוצאות
  // מתחילות להיכנס. סינון לפי locked היה עוצר את הסנכרון של כל שבוע פעיל.
  return Week.find({ _id: { $in: candidateIds } });
};

// נעילת שבועות שזמן הנעילה שלהם עבר. עד עכשיו הדגל locked התהפך רק כשמישהו
// ניסה להמר באיחור, ולכן שבועות ישנים נשארו מסומנים כפתוחים לנצח. ההימור עצמו
// תמיד נחסם לפי lockTime, כך שזו התאמה של המצב במסד למה שכבר קורה בפועל.
const lockExpiredWeeks = async () => {
  const res = await Week.updateMany(
    { locked: false, lockTime: { $ne: null, $lte: new Date() } },
    { $set: { locked: true } }
  );
  if (res.modifiedCount > 0) {
    console.log(`🔒 [CRON] locked ${res.modifiedCount} week(s) whose lock time passed`);
  }
};

// האם יש בשבוע תוצאה שנכנסה אחרי הפעם האחרונה שחושב הניקוד
const weekHasUnscoredResults = async (week) => {
  const newest = await Match.findOne(
    { weekId: week._id, resultUpdatedAt: { $ne: null } },
    'resultUpdatedAt'
  ).sort({ resultUpdatedAt: -1 });
  if (!newest?.resultUpdatedAt) return false;
  if (!week.scoresCalculatedAt) return true;
  if (newest.resultUpdatedAt > week.scoresCalculatedAt) return true;
  // הימור על משחק שכבר הסתיים שהשתנה אחרי החישוב (מנהל תיקן) - רשת ביטחון
  // אם החישוב המיידי (routes/bets.js) נכשל
  const scored = await Match.find({ weekId: week._id, 'result.team1Goals': { $ne: null }, 'result.team2Goals': { $ne: null } }).distinct('_id');
  return scored.length > 0 && !!(await require('./models/Bet').exists({ matchId: { $in: scored }, updatedAt: { $gt: week.scoresCalculatedAt } }));
};

// קריאות פנימיות הולכות לשרת הזה עצמו, ולא לכתובת קבועה: אחרת שרת הניסוי
// היה מסנכרן ומחשב ניקוד בשרת האמיתי
const INTERNAL_BASE = () => `http://127.0.0.1:${process.env.PORT || 5000}`;

// מסנכרן תוצאות לשבוע אחד, ומחשב ניקוד אם נכנס משהו חדש.
// משמש גם את הסריקה השעתית וגם את הסריקה הדקתית של מצב חי.
const syncAndScoreWeek = async (weekId, weekName = weekId) => {
  const base = INTERNAL_BASE();
  const r = await fetch(`${base}/api/external/sync-results/${weekId}`, {
    method: 'POST',
    headers: { 'X-Internal-Token': INTERNAL_TOKEN }
  });
  const j = await r.json().catch(() => null);

  // תוצאות שנכנסו אך הניקוד מעולם לא רץ עליהן. קורה אם חישוב הניקוד
  // נכשל, נפל ב-timeout, או שהתוצאות נכתבו בלי שהחישוב הופעל אחריהן.
  // בלי הבדיקה הזו הנקודות נשארות 0 לנצח - הסנכרון הבא כבר לא מוצא
  // מה לעדכן ולכן לעולם לא מפעיל חישוב.
  const week = await Week.findById(weekId);
  const stale = week ? await weekHasUnscoredResults(week) : false;

  if (!(j?.updated > 0 || stale)) return { updated: 0, calculated: false };

  const reason = j?.updated > 0 ? `updated ${j.updated}` : 'unscored results found';
  console.log(`🔄 week ${weekName}: ${reason}, calculating scores...`);

  // מתריעים רק על תוצאות שנכנסו בריצה הזו. תיקון רטרואקטיבי של ניקוד
  // ישן מתבצע בשקט, בלי להציף התראות על משחקים מלפני ימים.
  await fetch(`${base}/api/scores/calculate/${weekId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Token': INTERNAL_TOKEN },
    body: JSON.stringify({ matchIds: j?.updatedMatchIds || [] })
  });
  return { updated: j?.updated || 0, calculated: true };
};

const runResultsSync = async () => {
  try {
    await lockExpiredWeeks().catch((e) => console.warn('🔒 [CRON] lock sweep failed:', e.message));
    const weeks = await findWeeksToSync();
    if (weeks.length === 0) return;
    console.log(`🕐 [CRON] sync-results: scanning ${weeks.length} relevant week(s)`);
    for (const w of weeks) {
      try {
        await syncAndScoreWeek(w._id, w.name);
      } catch (e) {
        console.warn(`🕐 [CRON] week ${w.name} sync failed:`, e.message);
      }
    }
  } catch (err) {
    console.error('❌ [CRON] sync-results error:', err.message);
  }
};
// כל שעה בדקה 17 (כדי לא להתנגש עם שעה עגולה ולחסוך טראפיק לאתרים אחרים)
cron.schedule('17 * * * *', runResultsSync, { timezone: 'Asia/Jerusalem' });
// 💤 ליגות פרטיות נטושות מושהות פעם ביום, בצהריים - בלילה השרת ישן (services/leagueIdle)
// 00:05 - הצעות לשם שבוע מוכנות מראש לכל ליגה פעילה (מה משוחק בחלון הקרוב
// וניסוחי ה-AI בסגנון של הליגה), כדי שחלון "שבוע חדש" ייפתח מיד
cron.schedule('5 0 * * *', () => {
  if (mongoose.connection.readyState !== 1) return;
  require('./services/weekNameService').prepareAll()
    .then((r) => console.log(`🏷️ [week names] הוכן מראש: ${r.windows} חלונות, ${r.leagues} ליגות, AI ${r.ai} / נכשל ${r.failed}`))
    .catch((e) => console.warn('🏷️ [week names] ההכנה הלילית נכשלה:', e.message));
}, { timezone: 'Asia/Jerusalem' });
cron.schedule('23 12 * * *', () => require('./services/leagueIdle').pauseIdleLeagues().catch((e) => console.warn('💤 [leagues] השהיה נכשלה:', e.message)), { timezone: 'Asia/Jerusalem' });
// 🗑️ ליגות שנמחקו והגיע מועד המחיקה הסופית שלהן (services/leagueDelete)
cron.schedule('27 12 * * *', () => require('./services/leagueDelete').purgeDue().catch((e) => console.warn('🗑️ [leagues] מחיקה סופית נכשלה:', e.message)), { timezone: 'Asia/Jerusalem' });
console.log('🕐 Cron registered: sync-results every hour at minute 17');

// 📺 ערוצי שידור מ-365: כל שלוש שעות, ופעם אחת דקה וחצי אחרי עליית השרת -
// כך שגם השבוע שכבר באוויר מקבל ערוצים מיד אחרי פריסה
const { syncUpcomingTv } = require('./services/tvChannels');
const runTvSync = () => syncUpcomingTv().catch((e) => console.warn('📺 [TV] sync failed:', e.message));
cron.schedule('41 */3 * * *', runTvSync, { timezone: 'Asia/Jerusalem' });
setTimeout(runTvSync, 90 * 1000);
// 👕 צבעי חולצות למשחקים שיובאו לפני שהצבעים נשמרו. אחרי סבב הערוצים, כדי
// לא לפנות ל-365 משני המקומות באותו זמן. אחרי שהכל הושלם - לא עושה כלום
const { backfillKitColors } = require('./services/tvChannels');
setTimeout(() => backfillKitColors().catch((e) => console.warn('👕 [KIT] backfill failed:', e.message)), 4 * 60 * 1000);
console.log('📺 Cron registered: TV channels every 3 hours at minute 41');

// 🔴 סריקת מצב חי כל 10 שניות.
//
// כל משחקי השבוע נשלפים מ-365 בבקשה אחת - לא אחת למשחק - וכשיש משחקים
// חיים 365 עצמם מחזירים ttl=5, כלומר מצפים לרענון כל 5 שניות. 10 שניות
// עדיין שמרניות מזה. הסריקה רצה אך ורק כשיש משחק בחלון שידור, כך שברוב
// שעות היממה היא לא פונה ל-365 בכלל.
//
// כישלון מול הספק מפעיל נסיגה מתרחבת (ראה liveScores), כדי שקצב גבוה לא
// יתורגם להמשך הכאה בספק שכבר סירב.
//
// היא גם מקצרת דרמטית את הזמן עד שהניקוד מתעדכן: עד עכשיו תוצאה סופית
// יכלה לחכות עד שעה שלמה לסריקה השעתית, ועכשיו היא נתפסת תוך דקה.
const liveScores = require('./services/liveScores');

// 📣 התראות אירועים במשחק חי.
//
// האירועים נגזרים מהפרש בין תמונת המצב השמורה על המשחק לזו שחזרה עכשיו,
// והתמונה החדשה נשמרת מיד אחרי השליחה - כך שהפעלה מחדש של השרת באמצע
// משחק לא שולחת שוב את אותו שער.
//
// כל ארבעת הסוגים כבויים כברירת מחדל, ולכן ברוב המקרים אין למי לשלוח
// ואפילו לא נשלפת רשימת משתמשים.
const {
  detectEvents, describeEvent, eventDetails, eventKey, SETTING_BY_EVENT, SNAPSHOT_FIELDS, voidCounts
} = require('./services/matchEvents');

// sentInThisPoll מגיע מהסבב ולא נוצר כאן: אותו משחק יכול להיות שמור בשני
// מסמכים, וגם בשני שבועות שונים - ואז אלה שתי קריאות נפרדות. זיכרון
// משותף לכל הסבב הוא מה שהופך אותן לשליחה אחת
// הליגה הפרטית של שבוע (לסבב אחד - ממוטמן לכמה דקות)
const weekLeagueCache = new Map();
const weekLeagueOf = async (weekId) => {
  const k = String(weekId);
  const hit = weekLeagueCache.get(k);
  if (hit && Date.now() - hit.at < 5 * 60e3) return hit.id;
  const w = await Week.findById(weekId, 'privateLeagueId').lean();
  const id = w?.privateLeagueId || null;
  weekLeagueCache.set(k, { id, at: Date.now() });
  return id;
};

// התראה אישית למי שהפעיל "דרמה בדקה ה-90": הגול הפך את ההימור שלו (הצלה או
// שבר). נתפסת פעם אחת למשחק ולאירוע, ופעם אחת למשתמש בסבב (גם בכמה ליגות)
const notifyLateDrama = async (match, prev, event, key, sentInThisPoll) => {
  const { dramaFor, dramaText } = require('./services/lateDrama');
  const Bet = require('./models/Bet');
  const User = require('./models/User');
  const before = { team1Goals: prev?.team1Goals, team2Goals: prev?.team2Goals };
  const after = { team1Goals: event.team1Goals, team2Goals: event.team2Goals };
  if (before.team1Goals == null || before.team2Goals == null) return;
  const bets = await Bet.find({ matchId: match._id }, 'userId prediction').lean();
  if (!bets.length) return;
  const wanting = new Set((await User.find(
    { _id: { $in: bets.map((b) => b.userId) }, 'pushSettings.enabled': true, 'pushSettings.lateDramaAlerts': true }, '_id'
  ).lean()).map((u) => String(u._id)));
  const todo = bets
    .filter((b) => wanting.has(String(b.userId)) && !sentInThisPoll.has(`late|${match.externalId}|${key}|${b.userId}`))
    .map((b) => ({ b, d: dramaFor(b.prediction, before, after) }))
    .filter((x) => x.d);
  if (!todo.length) return;
  const claim = await Match.updateOne({ _id: match._id, notifiedEvents: { $ne: `late:${key}` } }, { $addToSet: { notifiedEvents: `late:${key}` } });
  if (claim.modifiedCount === 0) return;
  const { sendNotificationToUsers } = require('./services/pushNotifications');
  let n = 0;
  for (const { b, d } of todo) {
    sentInThisPoll.add(`late|${match.externalId}|${key}|${b.userId}`);
    const t = dramaText(d, match, after, n);
    await sendNotificationToUsers([b.userId], t.title, t.body, {
      type: d.kind === 'win' ? 'late_win' : 'late_loss',
      matchId: String(match._id),
      url: `/#/allbets?week=${match.weekId}&match=${match._id}`,
      dedupeKey: `late:${match._id}:${key}`
    });
    n++;
  }
  console.log(`🎭 [LIVE] דקה 90: ${match.team1} - ${match.team2} → ${n} התראות`);
};

const notifyLiveEvents = async (matches, games, sentInThisPoll = new Set()) => {
  const User = require('./models/User');
  const { sendNotificationToUsers } = require('./services/pushNotifications');
  const liveById = new Map(games.map((g) => [String(g.matchId), g]));

  for (const match of matches) {
    const live = liveById.get(String(match._id));
    if (!live) continue;

    const prev = typeof match.liveSnapshot?.toObject === 'function'
      ? match.liveSnapshot.toObject()
      : match.liveSnapshot;

    // דחייה או נטישה: הספק אומר את זה בטקסט הסטטוס בלבד, ובלעדיו המשחק
    // נשאר "טרם החל" לנצח - בלי תוצאה, בלי ניקוד, ובלי שאף מסך יסביר
    // למה השבוע לא נסגר
    if (!!match.postponed !== !!live.postponed) {
      await Match.updateOne({ _id: match._id }, {
        $set: {
          postponed: !!live.postponed,
          postponedText: live.postponed ? (live.statusText || 'נדחה') : null
        }
      });
      console.log(`📅 [LIVE] ${match.team1} - ${match.team2}: ${live.postponed ? `סומן כדחוי (${live.statusText})` : 'כבר אינו דחוי'}`);
    }

    // ירידה בתוצאה (חדשה, או שמחכה לאישור): בודקים מול אירועי 365 אם
    // באמת נרשם "השער נפסל" - כך שער שנפסל מדווח מיד, ותנודה בנתונים לא
    let detailsForVoids;
    const dropped = prev && prev.status === 'live' && (
      (prev.team1Goals != null && live.team1Goals != null && live.team1Goals < prev.team1Goals) ||
      (prev.team2Goals != null && live.team2Goals != null && live.team2Goals < prev.team2Goals));
    if (prev && (prev.dropAt != null || dropped)) {
      detailsForVoids = await liveScores.fetchGameDetails(match.externalId, { flipped: !!live.flipped });
    }
    const { events, next, changed } = detectEvents(prev, live, Date.now(), { voids: voidCounts(detailsForVoids) });
    if (!changed) continue;
    // התוצאה בסוף 90 הדקות נשמרת ברגע הראשון שרואים הארכה (התמונה הקודמת
    // היא עוד מלפני ההארכה), ונשארת עד סוף המשחק
    next.reg1 = prev?.reg1 ?? (live.extraTime ? (prev?.team1Goals ?? null) : null);
    next.reg2 = prev?.reg2 ?? (live.extraTime ? (prev?.team2Goals ?? null) : null);

    // התמונה נשמרת בכל מקרה, גם כשאין למי לשלוח, כי היא קו הבסיס להפרש הבא.
    //
    // הכתיבה מותנית בתמונה הקודמת ולא עיוורת: אם שתי סריקות רצות על אותו
    // משחק - שני מופעי שרת, או סבב שהתחיל לפני שהקודם הספיק לשמור - שתיהן
    // ראו את אותה תמונה ושתיהן היו שולחות את אותה התראה. כאן רק אחת מהן
    // מצליחה לכתוב, והשנייה יוצאת בלי לשלוח.
    //
    // updateOne ולא save: המסמך נשלף עם projection חלקי, וכתיבה ממוקדת של
    // השדה היחיד שהשתנה לא תלויה בשדות שלא נשלפו
    const guard = { _id: match._id };
    for (const field of SNAPSHOT_FIELDS) {
      guard[`liveSnapshot.${field}`] = prev?.[field] ?? null;
    }

    // רשומת היומן נכתבת באותה פעולה: מה הספק דיווח, וממה למה השתנה.
    // זו השורה שעונה על "למה יצאה ההתראה הזו" בלי לחפש בלוגים של Render
    const logEntry = {
      at: new Date(),
      kind: 'status',
      detail:
        `${prev?.status || '—'} → ${next.status || '—'}` +
        ` | ${next.team1Goals ?? '?'}-${next.team2Goals ?? '?'}` +
        (live.statusText ? ` | ${live.statusText}` : '') +
        (events.length > 0 ? ` | אירועים: ${events.map((e) => e.type).join(', ')}` : '')
    };

    const write = await Match.updateOne(guard, {
      $set: { liveSnapshot: next },
      $push: { liveLog: { $each: [logEntry], $slice: -40 } }
    });
    if (write.modifiedCount === 0) {
      console.warn(`📣 [LIVE] ${match.team1} - ${match.team2}: התמונה כבר עודכנה במקביל - לא נשלח שוב`);
      continue;
    }
    match.liveSnapshot = next;

    // undefined = עוד לא ניסינו, null = ניסינו ואין. כך לא מנסים פעמיים
    // באותה סריקה
    let details = detailsForVoids;

    for (const event of events) {
      // סוף משחק נשלח מחישוב הניקוד (routes/scores.js) ולא מכאן, כי שם
      // כבר ידוע כמה נקודות כל אחד הרוויח ומי קלע בול. שליחה גם כאן הייתה
      // מייצרת התראה כפולה, ובלי הניקוד
      if (event.type === 'end') continue;

      // דרמה בדקה ה-90: גול מאוחר ששינה את מצב ההימור (services/lateDrama)
      // במצב 90 דקות - רק תוספת הזמן של המחצית השנייה, לא גולים בהארכה
      // (הם לא משנים את התוצאה שנספרת). במצב משחק מלא - גם סוף ההארכה
      if (event.type === 'goal' && require('./services/scoringMode').isLateFor(
        await require('./services/scoringMode').modeOfWeek(match.weekId), live.minute, !!live.extraTime)) {
        await notifyLateDrama(match, prev, event, eventKey(event), sentInThisPoll)
          .catch((e) => console.warn('🎭 [LIVE] התראת דקה 90 נכשלה:', e.message));
      }

      const setting = SETTING_BY_EVENT[event.type];
      if (!setting) continue;

      const key = eventKey(event);

      // אותו משחק אמיתי יכול להיות שמור בכמה שבועות - גם בכמה ליגות
      // פרטיות. כל ליגה מקבלת את ההתראה לחבריה, אבל מי שחבר בשתי ליגות
      // עם אותו משחק מקבל אותה פעם אחת (הזיכרון של הסבב הוא לפי משתמש)
      const sharedKey = `${match.externalId}|${key}`;

      try {
        const leagueId = await weekLeagueOf(match.weekId);
        const memberFilter = leagueId ? { _id: { $in: await require('./services/leagueScope').memberIds(leagueId) } } : {};
        const recipients = (await User.find(
          { role: { $ne: 'admin' }, ...memberFilter, 'pushSettings.enabled': true, [`pushSettings.${setting}`]: true },
          '_id'
        )).filter((u) => !sentInThisPoll.has(`${sharedKey}|${u._id}`));
        if (recipients.length === 0) {
          if (sentInThisPoll.has(sharedKey)) console.warn(`📣 [LIVE] ${event.type} ל-${match.team1} - ${match.team2}: כולם כבר קיבלו (אותו משחק שמור פעמיים)`);
          continue;
        }
        sentInThisPoll.add(sharedKey);
        recipients.forEach((u) => sentInThisPoll.add(`${sharedKey}|${u._id}`));

        // פרטי האירוע - מי כבש, באיזו דקה, והאם VAR פסל - מגיעים מנתיב
        // נפרד, ולכן נטענים רק כשיש אירוע ויש למי לשלוח. פעם אחת למשחק
        // בסריקה, גם כששני אירועים קרו יחד
        if ((event.type === 'goal' || event.type === 'goalCancelled' || event.type === 'scoreCorrected') && details === undefined) {
          details = await liveScores.fetchGameDetails(match.externalId, { flipped: !!live.flipped });
        }

        const enriched = (event.type === 'goal' || event.type === 'goalCancelled')
          ? { ...event, details: eventDetails(event.type, event.scorer || event.side, details) }
          : event;

        const text = describeEvent(enriched, match.team1, match.team2);
        if (!text) continue;

        // ההתראה נתפסת לפני שהיא נשלחת, בכתיבה אחת אטומית: התנאי הוא
        // שהחתימה עוד לא ברשימה, ולכן רק הקורא הראשון מצליח לכתוב. זה מה
        // שהופך "המשחק התחיל" לחד-פעמי באמת - גם אם הספק ידווח שוב "טרם
        // החל" ואז "מתנהל", גם אחרי הפעלה מחדש של השרת וגם אם שתי סריקות
        // רצות במקביל. תמונת המצב לבדה רואה כל תנודה כשריקת פתיחה חדשה.
        //
        // נתפסת רק כשבאמת עומדים לשלוח: אם אף אחד לא ביקש את ההתראה הזו
        // אין מה לסמן, ומי שיפעיל אותה באמצע המשחק עדיין יקבל את הבא
        const claim = await Match.updateOne(
          { _id: match._id, notifiedEvents: { $ne: key } },
          { $addToSet: { notifiedEvents: key } }
        );
        if (claim.modifiedCount === 0) {
          console.warn(`📣 [LIVE] ${event.type} כבר נשלח ל-${match.team1} - ${match.team2} - לא נשלח שוב`);
          await Match.updateOne(
            { _id: match._id },
            { $push: { liveLog: { $each: [{ at: new Date(), kind: 'blocked', detail: `${key} - כבר נשלח` }], $slice: -40 } } }
          );
          continue;
        }

        await sendNotificationToUsers(
          recipients.map((u) => u._id),
          text.title,
          text.body,
          {
            type: `match_${event.type}`,
            matchId: String(match._id),
            // לחיצה על ההתראה פותחת את "כל ההימורים" על המשחק עצמו - בזמן
            // משחק לשונית ההימורים ממילא ריקה. האירוע נכנס לכתובת כדי שגם
            // התראה שנייה על אותו משחק תגלול אליו כשהאפליקציה כבר פתוחה שם
            url: `/#/allbets?week=${match.weekId}&match=${match._id}&e=${encodeURIComponent(key)}`,
            // החתימה נושאת את המזהה החיצוני ולא את מזהה המסמך, כדי ששני
            // מסמכים לאותו משחק יישאו את אותו tag ויתלכדו על המכשיר
            dedupeKey: `${match.externalId}:${key}`
          }
        );
        console.log(`📣 [LIVE] ${event.type}: ${match.team1} - ${match.team2} → ${recipients.length} משתמשים`);
        await Match.updateOne(
          { _id: match._id },
          { $push: { liveLog: { $each: [{ at: new Date(), kind: 'sent', detail: `${key} → ${recipients.length} משתמשים` }], $slice: -40 } } }
        );
      } catch (err) {
        // התראה שנכשלה לא אמורה לעצור את הסריקה או את חישוב הניקוד.
        // התפיסה משוחררת כדי שהסריקה הבאה תנסה שוב - אחרת אירוע שנכשל
        // ברשת היה נחשב "כבר נשלח" ולא היה יוצא לעולם
        await Match.updateOne({ _id: match._id }, { $pull: { notifiedEvents: key } });
        console.warn(`📣 [LIVE] שליחת ${event.type} נכשלה:`, err.message);
      }
    }
  }
};

let livePollInFlight = false;

const runLivePoll = async () => {
  if (livePollInFlight) return;

  // בזמן נסיגה אחרי כישלון לא נוגעים בכלום: לא בספק, לא במסד, וגם לא
  // ב-cache - invalidate היה מוחק את התשובה האחרונה שמסך השחקנים מגיש
  if (liveScores.inBackoff()) return;

  livePollInFlight = true;
  try {
    const now = Date.now();
    // מועמדים לפי תאריך בלבד, כדי לא לשלוף את כל המשחקים בכל דקה
    const from = new Date(now - 4 * 60 * 60 * 1000);
    const to = new Date(now + 10 * 60 * 1000);
    const candidates = await Match.find(
      { fullDate: { $gte: from, $lte: to }, externalId: { $ne: null } },
      'weekId externalId fullDate result team1 team2 liveSnapshot postponed'
    );
    const inWindow = candidates.filter((m) => liveScores.inBroadcastWindow(m, now));
    if (inWindow.length === 0) return;

    // אותו משחק שמור בשני מסמכים - באותו שבוע או בשניים - הוא מקור להתראה
    // כפולה וגם לניקוד כפול, והוא לא נראה בשום מסך אחד. מדווח כאן כדי
    // שאפשר יהיה למצוא אותו במקום לנחש
    // בתוך אותה ליגה פרטית בלבד: אותו משחק בשתי ליגות שונות זה תקין
    const copies = new Map();
    const copyKey = async (m) => `${await weekLeagueOf(m.weekId)}|${m.externalId}`;
    for (const m of inWindow) {
      const id = await copyKey(m);
      copies.set(id, (copies.get(id) || 0) + 1);
    }
    for (const m of inWindow) {
      if (copies.get(await copyKey(m)) > 1) {
        console.warn(`⚠️ [LIVE] ${m.team1} - ${m.team2} שמור יותר מפעם אחת (שבוע ${m.weekId}, מסמך ${m._id})`);
      }
    }

    // משותף לכל השבועות בסבב, ולא לכל שבוע בנפרד
    const sentInThisPoll = new Set();

    const byWeek = new Map();
    for (const m of inWindow) {
      const key = String(m.weekId);
      if (!byWeek.has(key)) byWeek.set(key, []);
      byWeek.get(key).push(m);
    }

    for (const [weekId, matches] of byWeek) {
      liveScores.invalidate(weekId);
      const games = await liveScores.getLiveForWeek(weekId, matches);

      await notifyLiveEvents(matches, games, sentInThisPoll);

      // משחק שהסתיים אצל הספק אך עדיין אין לו תוצאה אצלנו. הבדיקה הזו
      // אידמפוטנטית - ברגע שהתוצאה נכנסה היא כבר לא מזוהה שוב.
      const hasResult = new Map(
        matches.map((m) => [String(m._id), m.result && m.result.team1Goals != null])
      );
      const newlyFinished = games.filter((g) => g.status === 'finished' && !hasResult.get(g.matchId));
      if (newlyFinished.length === 0) continue;

      console.log(`🔴 [LIVE] ${newlyFinished.length} match(es) just finished, syncing week ${weekId}`);
      await syncAndScoreWeek(weekId);
    }
  } catch (err) {
    console.warn('🔴 [LIVE] poll failed:', err.message);
  } finally {
    livePollInFlight = false;
  }
};

// שישה שדות ולא חמישה: השדה הראשון הוא שניות. node-cron תומך בזה,
// וזו הדרך היחידה לרדת מתחת לדקה
cron.schedule('*/10 * * * * *', runLivePoll, { timezone: 'Asia/Jerusalem' });
console.log('🔴 Cron registered: live poll every 10s (only while matches are on)');

// ⏰ תזכורת לפני נעילת שבוע.
//
// האפליקציה הבטיחה את התזכורת הזו מאז ומתמיד - היא מוצגת למשתמש בהפעלת
// ההתראות ואפשר לבחור כמה שעות מראש - אבל שום קוד מעולם לא שלח אותה.
//
// כל עשר דקות ולא כל שעה, כי הבחירה היא פר-משתמש: מי שביקש שעתיים אמור
// לקבל בערך בשעתיים, לא בטווח של שעה שלמה סביבן.
const { runLockReminders } = require('./services/lockReminder');

const runReminders = async () => {
  try {
    await runLockReminders();
  } catch (err) {
    console.error('⏰ [REMINDER] failed:', err.message);
  }
  // התראה למנהלים: מי עוד לא הימר (services/managerAlert)
  try {
    await require('./services/managerAlert').runManagerAlerts();
  } catch (err) {
    console.error('👀 [MANAGER] failed:', err.message);
  }
  // תזכורת תשלום חודשית למי שלא שילם (services/payReminder)
  try {
    await require('./services/payReminder').runPayReminders();
  } catch (err) {
    console.error('💳 [PAY] failed:', err.message);
  }
};

cron.schedule('*/10 * * * *', runReminders, { timezone: 'Asia/Jerusalem' });
console.log('⏰ Cron registered: lock reminders every 10 minutes');

// McCannkey: משלים הימורים חסרים, ושעה ורבע לפני נעילה מעדכן את הכל
cron.schedule('*/10 * * * *', async () => {
  // זמני הנעילה של שבועות "לפי משחק" - ליתר ביטחון, אם משחק השתנה בדרך שלא עברה במסלולים
  await require('./services/weekLocks').syncAllActiveWeekLocks()
    .catch((err) => console.error('🔒 [weekLocks] failed:', err.message));
  require('./services/mccannkey').runMcCannkey()
    .catch((err) => console.error('🐒 [mccannkey] failed:', err.message));
}, { timezone: 'Asia/Jerusalem' });
console.log('🐒 Cron registered: McCannkey every 10 minutes');

// בדיקה יבשה - מי היה מקבל תזכורת עכשיו, בלי לשלוח דבר. למנהלים בלבד.
app.get('/api/admin/lock-reminders/preview', requireAdmin, async (req, res) => {
  try {
    res.json(await runLockReminders({ dryRun: true }));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.use(notFound);
app.use(onError);

const PORT = process.env.PORT || 5000;
require('./services/pushNotifications');
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🔐 Auth System: Username/Password`);

  // Keep-alive: ping ourselves every 14 minutes to prevent Render from sleeping
  // Disabled between 01:00-07:00 Israel time to save Render hours
  // לא בסביבת הניסוי: היא אמורה להירדם כשלא משתמשים בה. שירות ער כל הזמן
  // אוכל שעות מהמכסה החודשית של Render, שמשותפת לשרת האמיתי
  if (process.env.NODE_ENV !== 'development' && !IS_STAGING) {
    const RENDER_URL = 'https://football-betting-backend.onrender.com';
    setInterval(() => {
      const israelHour = new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem', hour: 'numeric', hour12: false });
      const hour = parseInt(israelHour, 10);
      if (hour >= 1 && hour < 7) {
        return; // Sleep hours - don't ping
      }
      fetch(`${RENDER_URL}/`)
        .then(() => console.log('🏓 Keep-alive ping sent'))
        .catch(() => console.log('🏓 Keep-alive ping failed (will retry)'));
    }, 14 * 60 * 1000);
    console.log('🏓 Keep-alive enabled: pinging every 14 min (paused 01:00-07:00 IST)');
  }
});