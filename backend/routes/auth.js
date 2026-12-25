const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { logAdminAction } = require('../services/auditService');
const { requireAdmin, requireSelfOrAdmin, requireUser } = require('../middleware/requireAdmin');
const { normalizeUsername } = require('../utils/username');
const authToken = require('../services/authToken');
const loginLimiter = require('../services/loginLimiter');
const { describeSubscription } = require('../services/deviceInfo');

// הכתובת האמיתית של המבקש. ב-Render הבקשה עוברת דרך פרוקסי
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
const router = express.Router();

// אוטומטית צור אדמין בהפעלת השרת
const createDefaultAdmin = async () => {
  try {
    // בדוק אם יש כבר אדמין
    const existingAdmin = await User.findOne({ username: 'adielklein' });
    if (existingAdmin) {
      console.log('✅ Admin user already exists');
      return;
    }

    // הסיסמה מגיעה ממשתנה סביבה בלבד. קודם היא הייתה כתובה כאן בטקסט גלוי,
    // בריפו ציבורי, כך שכל מי שהגיע לקוד יכול היה להתחבר כמנהל.
    const defaultPassword = process.env.DEFAULT_ADMIN_PASSWORD;
    if (!defaultPassword) {
      console.log('ℹ️ DEFAULT_ADMIN_PASSWORD not set - skipping default admin creation');
      return;
    }

    const hashedPassword = await bcrypt.hash(defaultPassword, 10);
    const adminUser = new User({
      name: 'עדיאל קליין',
      username: 'adielklein',
      password: hashedPassword,
      role: 'admin',
      theme: 'default'
    });

    await adminUser.save();
    console.log('🎉 Default admin user created: adielklein');
  } catch (error) {
    console.error('Error creating default admin:', error);
  }
};

// הרץ יצירת אדמין כשהמודול נטען
setTimeout(createDefaultAdmin, 2000);

// מה שהלקוח מקבל בכניסה (וגם במעבר בין חשבונות מקושרים)
const sessionUser = (user) => ({
  id: user._id,
  name: user.name,
  username: user.username,
  role: user.role,
  theme: user.theme || 'default',
  defaultTab: user.defaultTab || 'betting',
  extendedStats: !!user.extendedStats,
  nameLocked: !!user.nameLocked,
  avatar: user.avatar || '',
  hasLinked: !!(user.linkedAccounts && user.linkedAccounts.length),
  // הטוקן נשמר עם המשתמש במכשיר ונשלח בכל בקשה. בלעדיו השרת לא מזהה אותו
  token: authToken.sign({ uid: user._id, tv: user.tokenVersion || 0 })
});

// Login with username and password
// ללוג: בלי הסיסמה עצמה
const logSafe = (b) => (b && b.password ? { ...b, password: '***' } : b);

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ message: 'שם משתמש וסיסמה נדרשים' });
    }

    console.log('Login attempt:', username);

    const ip = clientIp(req);
    const waitMs = loginLimiter.blockedFor(ip, normalizeUsername(username));
    if (waitMs > 0) {
      return res.status(429).json({ message: `יותר מדי ניסיונות כושלים. אפשר לנסות שוב בעוד ${Math.ceil(waitMs / 60000)} דקות` });
    }

    // השם המנורמל (בלי תווי כיווניות, גרש אחיד), וגם המקורי - כדי ששמות
    // שנשמרו לפני הנרמול ימשיכו להתאים בדיוק כמו קודם
    const user = await User.findOne({
      username: { $in: [...new Set([String(username).trim(), normalizeUsername(username)])] }
    });
    // McCannkey הוא שחקן ממוחשב - אי אפשר להתחבר בשמו
    if (!user || user.role === 'bot') {
      loginLimiter.fail(ip, normalizeUsername(username));
      return res.status(401).json({ message: 'שם משתמש או סיסמה שגויים' });
    }

    // Check password
    const isValidPassword = await bcrypt.compare(String(password), user.password);
    if (!isValidPassword) {
      loginLimiter.fail(ip, normalizeUsername(username));
      require('../services/activityLog').logActivity({ user, action: 'login_failed', details: 'סיסמה שגויה' });
      return res.status(401).json({ message: 'שם משתמש או סיסמה שגויים' });
    }
    loginLimiter.succeed(ip, normalizeUsername(username));

    console.log(`התחברות מוצלחת: ${user.name} (${user.role}) - ערכת נושא: ${user.theme || 'default'}`);
    require('../services/activityLog').logActivity({ user, action: 'login', details: 'התחברות' });

    res.json({ message: 'התחברות מוצלחת', user: sessionUser(user) });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'שגיאה פנימית' });
  }
});

// הרשמה עצמית - רק עם קישור הזמנה תקף לליגה פרטית. אין הרשמה פתוחה: מי
// שאין לו קוד לא יכול לפתוח משתמש. מוגבל בקצב כמו הכניסה
router.post('/register', async (req, res) => {
  try {
    const ip = clientIp(req);
    const waitMs = loginLimiter.blockedFor(ip, '__register__');
    if (waitMs > 0) return res.status(429).json({ message: `יותר מדי ניסיונות. אפשר לנסות שוב בעוד ${Math.ceil(waitMs / 60000)} דקות` });
    loginLimiter.fail(ip, '__register__'); // כל ניסיון נספר, גם מוצלח

    const { leagueByCode, joinByCode } = require('./privateLeagues');
    const lg = await leagueByCode(req.body?.code);
    if (!lg || lg.active === false) return res.status(404).json({ message: 'קישור ההזמנה לא תקין' });
    if (lg.inviteOpen === false) return res.status(410).json({ message: 'ההצטרפות לליגה הזו סגורה כרגע' });

    const name = String(req.body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const username = normalizeUsername(req.body?.username);
    const password = String(req.body?.password || '');
    if (name.length < 2) return res.status(400).json({ message: 'השם קצר מדי' });
    if (!username || username.length < 3) return res.status(400).json({ message: 'שם המשתמש קצר מדי (לפחות 3 תווים)' });
    if (password.length < 4) return res.status(400).json({ message: 'הסיסמה קצרה מדי (לפחות 4 תווים)' });
    if (await User.exists({ username })) return res.status(409).json({ message: 'שם המשתמש תפוס, אפשר לבחור אחר' });

    const user = await User.create({ name, username, password: await bcrypt.hash(password, 10), passwordPlain: password, role: 'player', theme: 'default' });
    const joined = await joinByCode(user._id, req.body?.code);
    if (joined.error) {
      // הליגה התמלאה בדיוק עכשיו - לא משאירים משתמש בלי ליגה
      await User.deleteOne({ _id: user._id });
      return res.status(joined.status).json({ message: joined.error });
    }
    require('../services/activityLog').logActivity({ user, action: 'register', details: `נרשם דרך הזמנה ל${lg.name}` });

    res.status(201).json({
      message: 'נרשמת בהצלחה',
      user: {
        id: user._id, name: user.name, username: user.username, role: user.role, theme: user.theme,
        defaultTab: 'betting', extendedStats: false, nameLocked: false,
        token: authToken.sign({ uid: user._id, tv: user.tokenVersion || 0 })
      },
      league: { _id: lg._id, name: lg.name }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'שגיאה פנימית' });
  }
});

// Get all users (for admin)
router.get('/users', async (req, res) => {
  try {
    // ליגות פרטיות: שחקן רואה רק את חברי הליגה שלו (ו-McCannkey אם הליגה
    // מפעילה אותו), ואת עצמו. מנהל ראשי בלי ליגה נבחרת - את כולם
    const { playersFilter } = require('../services/leagueScope');
    const all = !!req.league?.all;
    let query = {};
    if (!all) {
      const f = await playersFilter(req, { base: {}, includeBot: true });
      const ids = [...(f._id?.$in || [])];
      if (req.authUser) ids.push(req.authUser._id);
      query = { _id: { $in: ids } };
    }
    const users = await User.find(query)
      .select('name username role theme pushSettings nameLocked defaultTab extendedStats avatar')
      .lean();

    // הנתיב הזה פתוח - האפליקציה צריכה את שמות השחקנים כדי להציג טבלאות.
    // עד עכשיו הוא החזיר גם את אובייקטי המנוי המלאים של כולם, כולל
    // כתובת הדחיפה ומפתחות ההצפנה של כל מכשיר. אי אפשר לשלוח התראה בלי
    // מפתח ה-VAPID הפרטי, אבל כתובות הדחיפה הן מזהי מכשיר ואין שום סיבה
    // שהן יהיו גלויות. מוחזר סיכום בלבד.
    const summarize = (ps) => {
      const subs = [
        ...(Array.isArray(ps?.subscriptions) ? ps.subscriptions : []),
        ...(ps?.subscription ? [ps.subscription] : [])
      ];
      return {
        enabled: !!ps?.enabled,
        hoursBeforeLock: ps?.hoursBeforeLock ?? 2,
        exactScoreAlerts: ps?.exactScoreAlerts !== false,
        // גם אלה חלק מהסיכום: בלעדיהם כל קורא היה מסיק שהן כבויות
        goalAlerts: !!ps?.goalAlerts,
        redCardAlerts: !!ps?.redCardAlerts,
        matchStartAlerts: !!ps?.matchStartAlerts,
        matchEndAlerts: !!ps?.matchEndAlerts,
        lateDramaAlerts: !!ps?.lateDramaAlerts,
        deviceCount: subs.length,
        // כמה מהמכשירים הם של אפל. מסך שליחת ההתראות משתמש בזה כדי
        // להזהיר שהתמונה לא תוצג להם - WebKit לא מממש את image.
        appleDevices: subs.filter((x) => String(x?.endpoint || '').includes('web.push.apple.com')).length,
        // לרשימת "משתמשים" במסך ההתראות: איזה מכשיר, מתי נראה, מתי הגיעה
        // אליו התראה, ומתי המכשיר האחרון התנתק (בלי כתובות הדחיפה עצמן)
        devices: subs.map(describeSubscription),
        lostAt: ps?.lostAt || null,
        lostCount: ps?.lostCount || 0,
        lastDeliveredAt: ps?.lastDeliveredAt || null
      };
    };

    // שחקן לא צריך את שם המשתמש ואת הגדרות ההתראות של אחרים - רק של עצמו
    const me = String(req.authUser?._id || '');
    const isAdminReq = req.authUser?.role === 'admin';
    res.json(users.map((u) => (isAdminReq || String(u._id) === me
      ? { ...u, pushSettings: summarize(u.pushSettings) }
      : { _id: u._id, name: u.name, role: u.role, theme: u.theme, avatar: u.avatar || '' })));
  } catch (error) {
    console.error('Error getting users:', error);
    res.status(500).json({ message: error.message });
  }
});

// Add new user (admin only)
router.post('/users', requireAdmin, async (req, res) => {
  try {
    console.log('Creating new user:', logSafe(req.body));
    const { name, password, role = 'player', theme = 'default', adminId } = req.body;
    const username = normalizeUsername(req.body.username);
    
    if (!name || !username || !password) {
      return res.status(400).json({ message: 'שם, שם משתמש וסיסמה נדרשים' });
    }
    
    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(400).json({ message: 'שם משתמש כבר קיים' });
    }
    
    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const user = new User({ 
      name, 
      username, 
      password: hashedPassword,
      // העותק הקריא, כדי שמנהל יוכל לעזור למי ששכח. ראו הערה במודל
      passwordPlain: password,
      role,
      theme
    });
    await user.save();
    // שחקן חדש - חבר בליגה שהמנהל בחר (בבקשה או בכותרת), ואחרת בליגה הראשית
    if (user.role === 'player') {
      const { mainLeagueId } = require('../services/leagueMigration');
      const chosen = /^[a-f0-9]{24}$/i.test(String(req.body?.privateLeagueId || '')) ? req.body.privateLeagueId : (req.league?.id || await mainLeagueId());
      await require('../models/Membership').updateOne(
        { userId: user._id, privateLeagueId: chosen },
        { $setOnInsert: { role: 'player', active: true, joinedAt: new Date() } },
        { upsert: true }
      ).catch((e) => console.warn('⚠️ [leagues] חברות לשחקן חדש:', e.message));
    }
    
    console.log('User created successfully:', user);

    // Audit log
    if (adminId) {
      logAdminAction(adminId, 'יצירת משתמש', `${name} (${username}, ${role})`, { userId: user._id });
    }

    res.status(201).json({
      user: {
        id: user._id,
        name: user.name,
        username: user.username,
        role: user.role,
        theme: user.theme
      }
    });
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({ message: error.message });
  }
});

// ערכת הנושא של המשתמש עצמו.
//
// עד עכשיו רק אדמין יכול היה לשנות אותה, דרך הנתיב הכללי של עדכון
// משתמש - כלומר העדפה אישית לגמרי, איזו קבוצה אני אוהד, הצריכה לבקש
// ממנהל. כאן המשתמש משנה את שלו בלבד, ורק את השדה הזה: התפקיד, השם
// והסיסמה אינם נגישים מכאן.
router.patch('/users/:id/theme', requireSelfOrAdmin((req) => req.params.id), async (req, res) => {
  try {
    const theme = String(req.body?.theme || '').trim().slice(0, 60);
    if (!theme) return res.status(400).json({ message: 'חסרה ערכת נושא' });

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { theme },
      { new: true }
    ).select('name username role theme');

    if (!user) return res.status(404).json({ message: 'User not found' });

    if (String(req.authUser?._id) === String(user._id)) {
      require('../services/activityLog').logActivity({ user, action: 'theme_change', details: `ערכת נושא: ${theme}`, mergeMs: 3 * 60e3 });
    }

    res.json({ theme: user.theme });
  } catch (error) {
    console.error('Error updating theme:', error);
    res.status(500).json({ message: error.message });
  }
});

// פרופיל המשתמש עצמו: שם תצוגה ומסך פתיחה.
//
// שניהם היו עד עכשיו מאחורי נתיב ניהולי - כלומר כדי לתקן ניקוד בשם או
// להיכנס ישר לטבלה היה צריך לבקש ממנהל. שם נעול (nameLocked) נשאר
// בשליטת המנהל בלבד.
router.patch('/users/:id/profile', requireSelfOrAdmin((req) => req.params.id), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isAdminRequest = !!req.adminUser;
    const updates = {};

    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim().slice(0, 40);
      if (!name) return res.status(400).json({ message: 'השם לא יכול להיות ריק' });
      if (user.nameLocked && !isAdminRequest) {
        return res.status(403).json({ message: 'השם שלך נעול לשינוי. פנה למנהל' });
      }
      updates.name = name;
    }

    if (req.body.defaultTab !== undefined) {
      updates.defaultTab = String(req.body.defaultTab).trim().slice(0, 20) || 'betting';
    }

    if (req.body.extendedStats !== undefined) {
      updates.extendedStats = Boolean(req.body.extendedStats);
    }

    // דמות: מזהה קצר בלבד (הקבצים עצמם באפליקציה). ריק = בלי דמות
    if (req.body.avatar !== undefined) {
      const av = String(req.body.avatar || '').trim();
      if (av && !/^[a-z0-9-]{1,40}$/.test(av)) return res.status(400).json({ message: 'דמות לא תקינה' });
      updates.avatar = av;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'אין מה לעדכן' });
    }

    const TAB_HE = { betting: 'הימורים', allbets: 'כל ההימורים', leaderboard: 'טבלה', history: 'היסטוריה', stats: 'סטטיסטיקה' };
    const changes = [];
    if (updates.name !== undefined && updates.name !== user.name) changes.push(`שם: ${user.name} ← ${updates.name}`);
    if (updates.defaultTab !== undefined && updates.defaultTab !== (user.defaultTab || 'betting')) changes.push(`מסך פתיחה: ${TAB_HE[updates.defaultTab] || updates.defaultTab}`);
    if (updates.avatar !== undefined && updates.avatar !== (user.avatar || '')) changes.push(`דמות: ${updates.avatar || 'בלי'}`);
    if (updates.extendedStats !== undefined && updates.extendedStats !== !!user.extendedStats) changes.push(`נתונים מורחבים ${updates.extendedStats ? 'הופעלו' : 'כובו'}`);

    Object.assign(user, updates);
    await user.save();

    if (changes.length && String(req.authUser?._id) === String(user._id)) {
      require('../services/activityLog').logActivity({ user, action: 'profile_change', details: changes.join(' · ') });
    }

    res.json({ name: user.name, defaultTab: user.defaultTab, extendedStats: !!user.extendedStats, nameLocked: user.nameLocked, avatar: user.avatar || '' });
  } catch (error) {
    console.error('Error updating profile:', error);
    res.status(500).json({ message: error.message });
  }
});

// החלפת סיסמה על ידי המשתמש עצמו.
//
// המשתמש חייב לדעת את הסיסמה הנוכחית; מנהל שמאפס למי ששכח אינו חייב.
// בשני המקרים מתעדכן גם העותק הקריא, אחרת הוא היה מציג סיסמה ישנה -
// וזה גרוע יותר מלא להציג כלום.
router.patch('/users/:id/password', requireSelfOrAdmin((req) => req.params.id), async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const password = String(newPassword || '');

    if (password.length < 4) {
      return res.status(400).json({ message: 'הסיסמה החדשה קצרה מדי (לפחות 4 תווים)' });
    }

    const user = await User.findById(req.params.id).select('+passwordPlain');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const isAdminRequest = !!req.adminUser;
    if (!isAdminRequest) {
      const valid = await bcrypt.compare(String(currentPassword || ''), user.password);
      if (!valid) return res.status(403).json({ message: 'הסיסמה הנוכחית שגויה' });
    }

    user.password = await bcrypt.hash(password, 10);
    user.passwordPlain = password;
    // סיסמה חדשה מנתקת כל מכשיר שהתחבר עם הקודמת
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    if (isAdminRequest && req.adminUser) {
      logAdminAction(req.adminUser._id, 'איפוס סיסמה', user.name, { userId: user._id });
    } else {
      require('../services/activityLog').logActivity({ user, action: 'password_change', details: 'שינוי סיסמה' });
      // מי שהחליף לעצמו נשאר מחובר במכשיר הזה - הלקוח קולט את הטוקן מהכותרת
      res.set('X-Auth-Token', authToken.sign({ uid: user._id, tv: user.tokenVersion }));
    }

    res.json({ message: 'הסיסמה עודכנה' });
  } catch (error) {
    console.error('Error updating password:', error);
    res.status(500).json({ message: error.message });
  }
});

// הצגת סיסמה למנהל, למי ששכח.
//
// נתיב נפרד ולא שדה ברשימת המשתמשים: סיסמה קריאה לא צריכה לנסוע ברשת
// בכל טעינת מסך, אלא רק כשמישהו באמת ביקש לראות אותה - וכל בקשה כזו
// נרשמת ביומן הפעולות, כדי שצפייה בסיסמה של מישהו תשאיר עקבות.
router.get('/users/:id/password', requireAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('+passwordPlain name username');
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (req.adminUser) {
      logAdminAction(req.adminUser._id, 'צפייה בסיסמה', user.name, { userId: user._id });
    }

    res.json({
      // סיסמה שנקבעה לפני שהשדה הזה קיים אינה שמורה בשום מקום קריא
      password: user.passwordPlain || null,
      username: user.username
    });
  } catch (error) {
    console.error('Error reading password:', error);
    res.status(500).json({ message: error.message });
  }
});

// Update user (admin only)
router.patch('/users/:id', requireAdmin, async (req, res) => {
  try {
    console.log(`Updating user ${req.params.id}:`, logSafe(req.body));
    const { name, role, password, theme, adminId, nameLocked } = req.body;
    const username = req.body.username === undefined ? undefined : normalizeUsername(req.body.username);

    if (username === '') {
      return res.status(400).json({ message: 'שם משתמש לא יכול להיות ריק' });
    }

    // שם משתמש תפוס היה נופל על האינדקס הייחודי כשגיאת שרת לא מובנת
    if (username) {
      const taken = await User.findOne({ username, _id: { $ne: req.params.id } }).select('_id');
      if (taken) return res.status(400).json({ message: 'שם משתמש כבר קיים' });
    }
    
    const updateData = { name, username, role };

    if (nameLocked !== undefined) {
      updateData.nameLocked = !!nameLocked;
    }
    
    if (theme !== undefined) {
      updateData.theme = theme;
      console.log(`🎨 Updating theme to: ${theme}`);
    }
    
    // If password is provided, hash it
    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
      // גם העותק הקריא, אחרת הוא יישאר על הסיסמה הקודמת
      updateData.passwordPlain = password;
      // מנתק את המכשירים שהתחברו עם הסיסמה הקודמת
      updateData.$inc = { tokenVersion: 1 };
    }
    
    const user = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    ).select('name username role theme pushSettings'); // 🔧 FIX: הוסף pushSettings
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    // Audit log
    if (adminId) {
      logAdminAction(adminId, 'עדכון משתמש', `${user.name} (${user.username})`, { userId: user._id });
    }

    console.log('Updated user:', user);
    res.json(user);
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ message: error.message });
  }
});

// Delete user (admin only)
router.delete('/users/:id', requireAdmin, async (req, res) => {
  try {
    console.log('Deleting user:', req.params.id);
    
    // Find user before deletion for audit
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Audit log before deletion
    const adminId = req.query.adminId;
    if (adminId) {
      logAdminAction(adminId, 'מחיקת משתמש', `${user.name} (${user.username})`, { userId: user._id });
    }

    await User.findByIdAndDelete(req.params.id);

    // Delete all user's bets
    await require('../models/Bet').deleteMany({ userId: req.params.id });
    // Delete all user's scores
    await require('../models/Score').deleteMany({ userId: req.params.id });
    await require('../models/Membership').deleteMany({ userId: req.params.id });
    
    console.log('User deleted successfully');
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ message: error.message });
  }
});

// Debug endpoint to check admin status
router.get('/check-admin', async (req, res) => {
  try {
    const admin = await User.findOne({ username: 'adielklein' });
    res.json({
      adminExists: !!admin,
      adminDetails: admin ? {
        name: admin.name,
        username: admin.username,
        role: admin.role,
        theme: admin.theme
      } : null,
      totalUsers: await User.countDocuments()
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ── חשבונות מקושרים ─────────────────────────────────────────────────
const MAX_LINKS = 3;
const linkedOf = async (uid) => {
  const me = await User.findById(uid, 'linkedAccounts').lean();
  const ids = (me?.linkedAccounts || []).map(String);
  if (!ids.length) return [];
  // רק קישורים הדדיים (אם צד אחד ביטל - אין מעבר)
  const others = await User.find({ _id: { $in: ids }, linkedAccounts: uid, role: { $ne: 'bot' } }, 'name username role theme avatar').lean();
  return others.map((o) => ({ id: o._id, name: o.name, username: o.username, role: o.role, theme: o.theme || 'default', avatar: o.avatar || '' }));
};

router.get('/linked', requireUser, async (req, res) => {
  try { res.json(await linkedOf(req.authUser._id)); } catch (e) { res.status(500).json({ message: e.message }); }
});

// קישור: שם המשתמש והסיסמה של החשבון השני
router.post('/link', requireUser, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    // אדמין מקשר בלי סיסמה (הוא ממילא מנהל את כל החשבונות). שחקן - רק עם
    // הסיסמה של החשבון השני
    // רק האדמין מקשר (את חשבון השחקן שלו). שחקנים לא רואים את האפשרות בכלל
    const isAdmin = req.authUser.role === 'admin';
    if (!isAdmin) return res.status(403).json({ message: 'הפעולה הזו מותרת למנהלים בלבד' });
    if (!username) return res.status(400).json({ message: 'צריך לבחור חשבון' });
    const ip = clientIp(req);
    const uname = normalizeUsername(username);
    const waitMs = loginLimiter.blockedFor(ip, uname);
    if (waitMs > 0) return res.status(429).json({ message: `יותר מדי ניסיונות. אפשר לנסות שוב בעוד ${Math.ceil(waitMs / 60000)} דקות` });
    const other = await User.findOne({ username: { $in: [...new Set([String(username).trim(), uname])] } });
    if (!other || other.role === 'bot' || (!isAdmin && !(await bcrypt.compare(String(password), other.password)))) {
      loginLimiter.fail(ip, uname);
      return res.status(401).json({ message: isAdmin ? 'לא נמצא משתמש בשם הזה' : 'שם משתמש או סיסמה שגויים' });
    }
    loginLimiter.succeed(ip, uname);
    const me = await User.findById(req.authUser._id);
    if (String(other._id) === String(me._id)) return res.status(400).json({ message: 'זה החשבון שכבר מחובר' });
    const has = (u, id) => (u.linkedAccounts || []).some((x) => String(x) === String(id));
    if ((!has(me, other._id) && (me.linkedAccounts || []).length >= MAX_LINKS) || (!has(other, me._id) && (other.linkedAccounts || []).length >= MAX_LINKS)) {
      return res.status(400).json({ message: `אפשר לקשר עד ${MAX_LINKS} חשבונות` });
    }
    await User.updateOne({ _id: me._id }, { $addToSet: { linkedAccounts: other._id } });
    await User.updateOne({ _id: other._id }, { $addToSet: { linkedAccounts: me._id } });
    require('../services/activityLog').logActivity({ user: me, action: 'account_link', details: `קישור לחשבון ${other.name} (${other.username})` });
    res.json(await linkedOf(me._id));
  } catch (e) {
    console.error('link error:', e);
    res.status(500).json({ message: 'שגיאה פנימית' });
  }
});

// ביטול קישור - משני הצדדים
router.delete('/link/:id', requireUser, async (req, res) => {
  try {
    const me = req.authUser._id;
    await User.updateOne({ _id: me }, { $pull: { linkedAccounts: req.params.id } });
    await User.updateOne({ _id: req.params.id }, { $pull: { linkedAccounts: me } });
    res.json(await linkedOf(me));
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// מעבר לחשבון מקושר: מחזיר כניסה מלאה לחשבון השני
router.post('/switch', requireUser, async (req, res) => {
  try {
    const target = String(req.body?.id || '');
    const ok = (await linkedOf(req.authUser._id)).some((a) => String(a.id) === target);
    if (!ok) return res.status(403).json({ message: 'החשבון הזה לא מקושר' });
    const user = await User.findById(target);
    if (!user) return res.status(404).json({ message: 'החשבון לא נמצא' });
    console.log(`🔁 מעבר חשבון: ${req.authUser.name} → ${user.name} (${user.role})`);
    require('../services/activityLog').logActivity({ user, action: 'login', details: `מעבר מחשבון ${req.authUser.name}` });
    res.json({ user: sessionUser(user) });
  } catch (e) {
    console.error('switch error:', e);
    res.status(500).json({ message: 'שגיאה פנימית' });
  }
});

// ── צפייה כמשתמש ───────────────────────────────────────────────────
// המנהל הראשי רואה את האפליקציה בדיוק כמו שחקן או מנהל ליגה, בלי לפעול
// בשמו: הטוקן שמונפק כאן מסומן (va), כל בקשה שמשנה משהו נחסמת בשרת
// (blockViewOnly), והוא פג אחרי שעה. לא נרשם ביומן הפעולות של המשתמש.
const viewTarget = async (id) => {
  if (!/^[a-f0-9]{24}$/i.test(String(id || ''))) return null;
  const u = await User.findById(id);
  return u && u.role !== 'admin' && u.role !== 'bot' ? u : null;
};

// הליגות של המשתמש, לבחירה באיזו ליגה לצפות
router.get('/view-as/:id/leagues', requireAdmin, async (req, res) => {
  try {
    const target = await viewTarget(req.params.id);
    if (!target) return res.status(404).json({ message: 'אי אפשר לצפות במשתמש הזה' });
    const Membership = require('../models/Membership');
    const PrivateLeague = require('../models/PrivateLeague');
    const mine = await Membership.find({ userId: target._id, active: true }, 'privateLeagueId role joinedAt').sort({ joinedAt: 1 }).lean();
    const leagues = await PrivateLeague.find({ _id: { $in: mine.map((m) => m.privateLeagueId) }, active: { $ne: false } }, 'name emoji color imageVersion isMain').lean();
    const byId = new Map(leagues.map((l) => [String(l._id), l]));
    res.json(mine.filter((m) => byId.has(String(m.privateLeagueId))).map((m) => {
      const l = byId.get(String(m.privateLeagueId));
      return { _id: l._id, name: l.name, emoji: l.emoji || '', color: l.color || '', imageVersion: l.imageVersion || 0, isMain: !!l.isMain, role: m.role };
    }));
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/view-as', requireAdmin, async (req, res) => {
  try {
    const target = await viewTarget(req.body?.id);
    if (!target) return res.status(404).json({ message: 'אי אפשר לצפות במשתמש הזה' });
    let leagueId = null;
    let league = null;
    if (req.body?.leagueId) {
      const Membership = require('../models/Membership');
      const ok = await Membership.exists({ userId: target._id, privateLeagueId: req.body.leagueId, active: true });
      if (!ok) return res.status(400).json({ message: 'המשתמש לא חבר בליגה הזו' });
      leagueId = String(req.body.leagueId);
      league = await require('../models/PrivateLeague').findById(leagueId, 'name emoji').lean();
    }
    const now = Date.now();
    const exp = now + authToken.VIEW_TTL_MS;
    const token = authToken.sign({ uid: target._id, tv: target.tokenVersion || 0, va: req.authUser._id, ttl: authToken.VIEW_TTL_MS }, now);
    console.log(`👁 צפייה כמשתמש: ${req.authUser.name} → ${target.name}`);
    res.json({
      user: { ...sessionUser(target), hasLinked: false, token, viewAs: { by: req.authUser.name, exp, league: league ? { name: league.name, emoji: league.emoji || '' } : null } },
      leagueId
    });
  } catch (e) {
    console.error('view-as error:', e);
    res.status(500).json({ message: 'שגיאה פנימית' });
  }
});

module.exports = router;
