const express = require('express');
const { requireAdmin, requireSelfOrAdmin } = require('../middleware/requireAdmin');
const { describeSubscription } = require('../services/deviceInfo');
const router = express.Router();
const User = require('../models/User');
const InAppNotification = require('../models/InAppNotification');
const {
  sendNotification,
  removeDeadSubscriptions,
  deadEndpointsFrom,
  sendNotificationToAll,
  sendNotificationToUsers,
  vapidKeys,
  checkRoute
} = require('../services/pushNotifications');
const { APP_ENV } = require('../services/environment');

// 🔧 פונקציית עזר - מחזירה את כל ה-subscriptions (תומך בשני המבנים)
function getUserSubscriptions(user) {
  // אם יש subscriptions (חדש) - החזר אותו
  if (user.pushSettings?.subscriptions && Array.isArray(user.pushSettings.subscriptions)) {
    return user.pushSettings.subscriptions;
  }
  
  // אם יש subscription (ישן) - החזר אותו כמערך
  if (user.pushSettings?.subscription) {
    return [user.pushSettings.subscription];
  }
  
  // אין כלום
  return [];
}

// 🔧 פונקציית עזר - בדיקה אם משתמש רשום
function isUserSubscribed(user) {
  const subs = getUserSubscriptions(user);
  return user.pushSettings?.enabled && subs.length > 0;
}

// קבל את ה-public key
router.get('/vapid-public-key', (req, res) => {
  console.log('📤 Sending VAPID public key');
  res.json({ publicKey: vapidKeys.publicKey });
});

// סטטיסטיקות - תומך בשני המבנים
router.get('/stats', requireAdmin, async (req, res) => {
  try {
    // רק חברי הליגה שנבחרה בפאנל (בלי ליגה נבחרת - כולם). בלי McCannkey
    const { playersFilter } = require('../services/leagueScope');
    const scope = await playersFilter(req, { base: { role: { $ne: 'bot' } } });
    const totalUsers = await User.countDocuments(scope);
    
    // 🔧 תמיכה בשני המבנים
    const enabledUsers = await User.countDocuments({
      ...scope,
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },  // חדש
        { 'pushSettings.subscription': { $exists: true, $ne: null } }  // ישן
      ]
    });
    
    const stats = {
      totalUsers,
      enabledUsers,
      disabledUsers: totalUsers - enabledUsers,
      percentage: totalUsers > 0 ? Math.round((enabledUsers / totalUsers) * 100) : 0
    };
    
    console.log('📊 Stats:', stats);
    res.json(stats);
  } catch (error) {
    console.error('Error getting stats:', error);
    res.status(500).json({ message: error.message });
  }
});

// 🛠️ תמונת ההתראות של כל המשתמשים, לאדמין.
//
// יושב כאן ולא ב-/auth/users בכוונה: הנתיב ההוא פתוח, כי האפליקציה צריכה
// ממנו שמות שחקנים לטבלאות, ולכן הוא מחזיר סיכום בלבד. העדפות התראה של
// כל אחד ורשימת המכשירים שלו אינן משהו שצריך להיות גלוי לכל קורא.
//
// גם כאן לא מוחזרת כתובת הדחיפה עצמה - היא מזהה מכשיר, ולתצוגה מספיק
// התיאור שנגזר ממנה.
router.get('/admin/overview', requireAdmin, async (req, res) => {
  try {
    // רק חברי הליגה שנבחרה בפאנל (בלי ליגה נבחרת - כולם)
    const { playersFilter } = require('../services/leagueScope');
    const users = await User.find(await playersFilter(req), 'name username pushSettings')
      .sort({ name: 1 })
      .lean();

    const rows = users.map((u) => {
      const ps = u.pushSettings || {};
      const subs = [
        ...(Array.isArray(ps.subscriptions) ? ps.subscriptions : []),
        ...(ps.subscription ? [ps.subscription] : [])
      ];

      return {
        userId: String(u._id),
        name: u.name,
        username: u.username,
        // "מופעל" בלי אף מכשיר רשום פירושו שההתראות לא יגיעו לאף מקום,
        // וזו בדיוק התקלה שהמסך הזה אמור לחשוף
        enabled: !!ps.enabled,
        deviceCount: subs.length,
        alerts: {
          hoursBeforeLock: ps.hoursBeforeLock ?? 2,
          exactScoreAlerts: ps.exactScoreAlerts !== false,
          goalAlerts: !!ps.goalAlerts,
          redCardAlerts: !!ps.redCardAlerts,
          matchStartAlerts: !!ps.matchStartAlerts,
          matchEndAlerts: !!ps.matchEndAlerts,
          lateDramaAlerts: !!ps.lateDramaAlerts
        },
        devices: subs.map(describeSubscription)
      };
    });

    res.json(rows);
  } catch (error) {
    console.error('Error building notifications overview:', error);
    res.status(500).json({ message: error.message });
  }
});

// קבל רשימת משתמשים עם התראות
router.get('/users', requireAdmin, async (req, res) => {
  try {
    const users = await User.find(
      { 
        'pushSettings.enabled': true,
        $or: [
          { 'pushSettings.subscriptions.0': { $exists: true } },
          { 'pushSettings.subscription': { $exists: true, $ne: null } }
        ]
      },
      'name username pushSettings'
    );
    
    res.json(users);
  } catch (error) {
    console.error('Error getting users:', error);
    res.status(500).json({ message: error.message });
  }
});

// קבל את כל המשתמשים
router.get('/all-users', requireAdmin, async (req, res) => {
  try {
    const users = await User.find({}, 'name username pushSettings');
    
    const formattedUsers = users.map(user => ({
      _id: user._id,
      name: user.name,
      username: user.username,
      isSubscribed: isUserSubscribed(user),
      deviceCount: getUserSubscriptions(user).length,
      hoursBeforeLock: user.pushSettings?.hoursBeforeLock || 2
    }));
    
    res.json(formattedUsers);
  } catch (error) {
    console.error('Error getting all users:', error);
    res.status(500).json({ message: error.message });
  }
});

// 🔧 שמור subscription - תמיכה בשני המבנים
router.post('/subscribe', requireSelfOrAdmin((req) => req.body?.userId), async (req, res) => {
  try {
    // silent - סנכרון רקע של מנוי קיים. בלעדיו כל פתיחה של האפליקציה
    // הייתה שולחת התראת "התראות הופעלו".
    const { userId, hoursBeforeLock, silent, model } = req.body;
    const { cleanSubscription, MAX_DEVICES } = require('../services/pushEndpoint');
    const subscription = cleanSubscription(req.body?.subscription);
    if (!subscription) {
      console.warn(`⚠️ [PUSH] מנוי לא תקין נדחה: ${String(req.body?.subscription?.endpoint || '').slice(0, 60)}`);
      return res.status(400).json({ message: 'המכשיר לא נתמך להתראות' });
    }

    console.log(`📥 Saving subscription for user ${userId}${silent ? ' (silent sync)' : ''} → ${String(req.body?.subscription?.endpoint || '').replace(/^https?:\/\//, '').split('/')[0]}`);
    
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    if (!user.pushSettings) {
      user.pushSettings = {};
    }
    
    // 🔧 אתחל subscriptions אם לא קיים
    if (!user.pushSettings.subscriptions) {
      user.pushSettings.subscriptions = [];
    }
    
    // בדוק אם ה-endpoint כבר קיים
    const existingIndex = user.pushSettings.subscriptions.findIndex(
      sub => sub.endpoint === subscription.endpoint
    );

    // מידע על המכשיר, לצד המנוי עצמו. כתובת הדחיפה מזהה את שירות הדחיפה
    // אבל לא את המכשיר, ולכן בלי זה מסך הניהול יכול לומר "Chrome" ולא
    // "אנדרואיד של מי". web-push קורא endpoint ו-keys בלבד ומתעלם מהשאר.
    //
    // הנתיב הזה נקרא גם בכל פתיחת אפליקציה (silent sync), ולכן lastSeenAt
    // עונה על השאלה שבאמת נשאלת כשהתראה לא הגיעה: המכשיר הזה עוד חי?
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
    // דגם מ-Client Hints. כרום מודרני לא מדווח דגם ב-User-Agent - הוא שם
    // שם את האות "K" - ולכן זה המקור היחיד שנותר
    const clientModel = String(model || '').trim().slice(0, 60) || null;
    const now = new Date();

    if (existingIndex >= 0) {
      console.log(`🔄 Updating existing subscription`);
      const previous = user.pushSettings.subscriptions[existingIndex] || {};
      user.pushSettings.subscriptions[existingIndex] = {
        ...subscription,
        userAgent: userAgent || previous.userAgent || null,
        model: clientModel || previous.model || null,
        addedAt: previous.addedAt || now,
        lastSeenAt: now,
        // באיזו סביבה המכשיר נרשם. שרת הניסוי שולח רק למכשירים שנרשמו אצלו
        env: APP_ENV
      };
    } else {
      console.log(`➕ Adding new subscription (total will be ${user.pushSettings.subscriptions.length + 1})`);
      user.pushSettings.subscriptions.push({
        ...subscription,
        userAgent: userAgent || null,
        model: clientModel,
        addedAt: now,
        lastSeenAt: now,
        // באיזו סביבה המכשיר נרשם. שרת הניסוי שולח רק למכשירים שנרשמו אצלו
        env: APP_ENV
      });
    }
    
    // תקרה למשתמש: הישנים ביותר יורדים
    if (user.pushSettings.subscriptions.length > MAX_DEVICES) {
      user.pushSettings.subscriptions = [...user.pushSettings.subscriptions]
        .sort((a, b) => new Date(b.lastSeenAt || 0) - new Date(a.lastSeenAt || 0)).slice(0, MAX_DEVICES);
    }

    user.pushSettings.enabled = true;

    // רק כשנשלח במפורש. סנכרון רקע אינו יודע מה המשתמש בחר, ו-|| 2 היה
    // מאפס את ההעדפה שלו בכל פתיחה של האפליקציה
    if (hoursBeforeLock !== undefined && hoursBeforeLock !== null) {
      user.pushSettings.hoursBeforeLock = hoursBeforeLock;
    } else if (user.pushSettings.hoursBeforeLock == null) {
      user.pushSettings.hoursBeforeLock = 2;
    }

    // המערך הוא Mixed, ומונגוס לא מזהה השמה לאיבר קיים בתוכו. בלי זה עדכון
    // של מנוי קיים פשוט לא נשמר - מה שכבר היה נכון לפני שדה lastSeenAt,
    // והוא זה שהופך את השקט הזה לניכר
    user.markModified('pushSettings.subscriptions');

    await user.save();
    
    console.log(`✅ Subscription saved for ${user.name} (${user.pushSettings.subscriptions.length} devices)`);
    
    const selfAct = String(req.authUser?._id) === String(user._id);
    if (!silent && selfAct) {
      require('../services/activityLog').logActivity({ user, action: 'push_on', details: clientModel ? `הפעלת התראות · ${clientModel}` : 'הפעלת התראות' });
    }

    if (silent) {
      return res.json({
        message: 'Subscription synced',
        deviceCount: user.pushSettings.subscriptions.length
      });
    }

    // שלח התראת בדיקה
    const payload = {
      title: '✅ התראות הופעלו',
      body: `תזכורת תגיע ${hoursBeforeLock || 2} שעות לפני נעילת השבוע`,
      icon: '/logo192.png',
      badge: '/logo192.png'
    };

    // מנוי שנוצר הרגע לפעמים עוד לא "התיישב" אצל Google, והשליחה הראשונה
    // נדחית ב-410 למרות שהוא תקין (נראה בלוג: 410, ואחרי 5 שניות אותו מנוי
    // עובד). ניסיון שני אחרי רגע, וגם אם הוא נכשל - ההרשמה עצמה נשמרה,
    // ואין סיבה להציג למשתמש שגיאה ולגרום לו להירשם שוב
    let sent = await sendNotification(subscription, payload);
    if (!sent) {
      await new Promise((r) => setTimeout(r, 2500));
      sent = await sendNotification(subscription, payload);
    }

    res.json({
      message: 'Subscription saved successfully',
      deviceCount: user.pushSettings.subscriptions.length,
      welcomeSent: sent
    });
  } catch (error) {
    console.error('Error saving subscription:', error);
    res.status(500).json({ message: error.message });
  }
});

// 🔧 בטל subscription
router.post('/unsubscribe', requireSelfOrAdmin((req) => req.body?.userId), async (req, res) => {
  try {
    const { userId, endpoint } = req.body;
    
    console.log(`📕 Unsubscribing device for user ${userId}`);
    
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    if (!endpoint) {
      // בטל את כל ההתראות
      user.pushSettings.enabled = false;
      user.pushSettings.subscriptions = [];
    } else {
      // הסר את המכשיר הספציפי
      if (user.pushSettings.subscriptions && Array.isArray(user.pushSettings.subscriptions)) {
        user.pushSettings.subscriptions = user.pushSettings.subscriptions.filter(
          sub => sub.endpoint !== endpoint
        );
        
        if (user.pushSettings.subscriptions.length === 0) {
          user.pushSettings.enabled = false;
        }
      }
    }
    
    await user.save();
    
    console.log(`✅ Unsubscribed ${user.name}`);
    if (String(req.authUser?._id) === String(user._id)) {
      require('../services/activityLog').logActivity({ user, action: 'push_off', details: 'כיבוי התראות במכשיר' });
    }
    res.json({ 
      message: 'Unsubscribed successfully',
      devicesRemaining: user.pushSettings.subscriptions?.length || 0
    });
  } catch (error) {
    console.error('Error unsubscribing:', error);
    res.status(500).json({ message: error.message });
  }
});

// ההגדרות של משתמש אחד, לקריאה במסך ההגדרות שלו.
//
// עד עכשיו המסך שלף את /auth/users - כל המשתמשים - וחיפש את עצמו שם.
// הנתיב ההוא מחזיר סיכום מקוצר של pushSettings, וההתראות על אירועי משחק
// לא היו בסיכום - ולכן המתגים נטענו תמיד ככבויים גם כשבמסד הם דלוקים.
// כאן מוחזר בדיוק מה שהמסך שומר, ורק עבור מי שמבקש.
router.get('/settings/:userId', requireSelfOrAdmin((req) => req.params.userId), async (req, res) => {
  try {
    const user = await User.findById(req.params.userId).select('pushSettings').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });

    const ps = user.pushSettings || {};
    res.json({
      enabled: !!ps.enabled,
      hoursBeforeLock: ps.hoursBeforeLock ?? 2,
      soundEnabled: ps.soundEnabled !== false,
      exactScoreAlerts: ps.exactScoreAlerts !== false,
      goalAlerts: !!ps.goalAlerts,
      redCardAlerts: !!ps.redCardAlerts,
      matchStartAlerts: !!ps.matchStartAlerts,
      matchEndAlerts: !!ps.matchEndAlerts,
      lateDramaAlerts: !!ps.lateDramaAlerts,
      managerAlerts: ps.managerAlerts !== false,
      managerAlertHours: ps.managerAlertHours || 3,
      managerAllBetAlert: !!ps.managerAllBetAlert
    });
  } catch (error) {
    console.error('Error loading settings:', error);
    res.status(500).json({ message: error.message });
  }
});

// עדכן הגדרות
router.patch('/settings', requireSelfOrAdmin((req) => req.body?.userId), async (req, res) => {
  try {
    const { userId, hoursBeforeLock, soundEnabled, exactScoreAlerts } = req.body;

    console.log(`⚙️ Updating settings for user ${userId}`);

    const updateFields = {
      'pushSettings.hoursBeforeLock': hoursBeforeLock,
      'pushSettings.soundEnabled': soundEnabled
    };
    if (exactScoreAlerts !== undefined) {
      updateFields['pushSettings.exactScoreAlerts'] = exactScoreAlerts;
    }

    // התראות אירועים במשחק חי. נשמרות רק כשנשלחו במפורש, כך שעדכון חלקי
    // של הגדרה אחרת לא מכבה אותן בטעות
    for (const key of ['goalAlerts', 'redCardAlerts', 'matchStartAlerts', 'matchEndAlerts', 'lateDramaAlerts', 'managerAlerts', 'managerAllBetAlert']) {
      if (req.body[key] !== undefined) {
        updateFields[`pushSettings.${key}`] = !!req.body[key];
      }
    }
    // התראה למנהל: כמה שעות לפני הנעילה (1-6)
    if (req.body.managerAlertHours !== undefined) {
      const h = Math.round(Number(req.body.managerAlertHours));
      if (h >= 1 && h <= 6) updateFields['pushSettings.managerAlertHours'] = h;
    }
    // עדכון רק של הגדרות המנהל לא נוגע בשאר
    if (hoursBeforeLock === undefined) delete updateFields['pushSettings.hoursBeforeLock'];
    if (soundEnabled === undefined) delete updateFields['pushSettings.soundEnabled'];

    const before = await User.findById(userId, 'pushSettings').lean();
    const user = await User.findByIdAndUpdate(userId, updateFields, { returnDocument: 'after' });
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (String(req.authUser?._id) === String(user._id)) {
      const { logActivity, pushSettingsDiff } = require('../services/activityLog');
      const diff = pushSettingsDiff(before?.pushSettings || {}, req.body);
      // כמה מתגים ברצף - שורה אחת (הפירוט של השינוי האחרון בה)
      if (diff) logActivity({ user, action: 'push_settings', details: diff, mergeMs: 3 * 60e3 });
    }
    
    console.log(`✅ Settings updated for ${user.name}`);
    res.json({ message: 'Settings updated successfully' });
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({ message: error.message });
  }
});

// ✅ שלח התראה לכולם - עם תמונה
router.post('/send-to-all', requireAdmin, async (req, res) => {
  try {
    const { title, body, imageUrl, data } = req.body; // ✅ הוספת imageUrl
    
    if (!title || !body) {
      return res.status(400).json({ message: 'Title and body are required' });
    }
    
    console.log('📢 Admin sending notification to all users');
    if (imageUrl) {
      console.log('🖼️ With image');
    }

    // ליגות פרטיות: לליגה שנבחרה בפאנל ("עובדים על"), או לכל הליגות -
    // כשלא נבחרה ליגה, או כשביקשו במפורש allLeagues
    const leagueId = !req.body.allLeagues && !req.league?.all ? req.league?.id : null;
    const members = leagueId ? await require('../services/leagueScope').memberIds(leagueId) : null;

    // שמירה כהתראה in-app (בלי ליגה = מופיעה בכל הליגות)
    await InAppNotification.create({ title, body, imageUrl: imageUrl || undefined, privateLeagueId: leagueId || null });

    const track = require('../services/pushTracking');
    const nid = await track.startSent({ kind: 'broadcast', title, body, privateLeagueId: leagueId, sentBy: req.authUser?._id });
    const result = await sendNotificationToAll(title, body, { ...(data || {}), ...(nid ? { nid } : {}) }, imageUrl, members);
    await track.finishSent(nid, result);
    result.scope = leagueId ? 'league' : 'all';

    res.json(result);
  } catch (error) {
    console.error('Error sending to all:', error);
    res.status(500).json({ message: error.message });
  }
});

// ✅ שלח התראה למשתמשים נבחרים - עם תמונה
router.post('/send-to-users', requireAdmin, async (req, res) => {
  try {
    const { userIds, title, body, imageUrl, data } = req.body; // ✅ הוספת imageUrl
    
    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: 'User IDs array is required' });
    }
    
    if (!title || !body) {
      return res.status(400).json({ message: 'Title and body are required' });
    }
    
    console.log(`📢 Admin sending notification to ${userIds.length} users`);
    if (imageUrl) {
      console.log('🖼️ With image');
    }

    // ההודעה בתוך האפליקציה - בליגה שנבחרה בפאנל (אחרת בכל הליגות)
    // רק לנמענים - עד עכשיו נשמרה בלי נמענים, וכל מי שפתח את האפליקציה ראה אותה
    await InAppNotification.create({
      title, body, imageUrl: imageUrl || undefined,
      privateLeagueId: req.league?.all ? null : req.league?.id || null,
      recipients: userIds.map(String)
    });

    const track = require('../services/pushTracking');
    const nid = await track.startSent({ kind: 'selective', title, body, privateLeagueId: req.league?.all ? null : req.league?.id || null, sentBy: req.authUser?._id });
    const result = await sendNotificationToUsers(userIds, title, body, { ...(data || {}), ...(nid ? { nid } : {}) }, imageUrl); // ✅ העברת imageUrl
    await track.finishSent(nid, result);

    res.json(result);
  } catch (error) {
    console.error('Error sending to users:', error);
    res.status(500).json({ message: error.message });
  }
});

const { visibleTo } = require('../services/inAppVisibility');

// קבלת ההתראה האחרונה (in-app)
router.get('/latest', async (req, res) => {
  try {
    // ההודעה האחרונה של הליגה של הבקשה, או הודעה לכל הליגות (בלי ליגה)
    const scope = req.league?.all ? {} : { privateLeagueId: { $in: [req.league?.id || null, null] } };
    // התראה אישית מוצגת רק לנמענים שלה
    const latest = await InAppNotification.findOne({ ...scope, ...visibleTo(req.authUser?._id) }).sort({ createdAt: -1 });
    res.json(latest || null);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// 🔧 בדיקת התראה - תומך בשני המבנים
router.post('/test', requireSelfOrAdmin((req) => req.body?.userId), async (req, res) => {
  try {
    const { userId } = req.body;
    
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    if (!isUserSubscribed(user)) {
      return res.status(400).json({ message: 'User not subscribed to notifications' });
    }
    
    const subscriptions = getUserSubscriptions(user);

    console.log(`🧪 Sending test to ${user.name} (${subscriptions.length} devices)`);
    
    const payload = {
      title: '🎯 בדיקת התראה',
      body: 'זו התראת בדיקה - ההתראות עובדות מצוין!',
      icon: '/logo192.png',
      badge: '/logo192.png',
      tag: `test-${Date.now()}`
    };

    let sent = 0;
    let failed = 0;
    const errors = [];

    for (const subscription of subscriptions) {
      const success = await sendNotification(subscription, payload, errors);
      if (success) {
        sent++;
      } else {
        failed++;
      }
    }

    console.log(`✅ Test sent: ${sent} success, ${failed} failed`);

    // גם בדיקה מנקה מנויים מתים, אחרת המשתמש נשאר מסומן כרשום
    const purged = await removeDeadSubscriptions(user, deadEndpointsFrom(errors));

    res.json({
      message: 'Test notification sent',
      sent,
      failed,
      purged,
      total: subscriptions.length,
      errors
    });
  } catch (error) {
    console.error('Error sending test:', error);
    res.status(500).json({ message: error.message });
  }
});

// ⚽ מי עדיין לא סיים להמר בשבוע, ודחיפה אליהם.
//
// "רשום לחודש" נקבע לפי MonthExclusion - רשימת מי שאינו משתתף בחודש.
// שחקן שהוחרג מהחודש של השבוע לא אמור לקבל דחיפה להמר בו: הוא בכלל לא
// בתחרות החודש הזה, וההתראה תיראה לו כטעות.

// allOpen: מי שחסר לו הימור על משחק פתוח כלשהו (כמו במסך "מצב הליגה"), ולא
// רק על המשחק הקרוב
const loadPending = async (weekId, { allOpen = false } = {}) => {
  const Week = require('../models/Week');
  const Match = require('../models/Match');
  const Bet = require('../models/Bet');
  const MonthExclusion = require('../models/MonthExclusion');
  const { classifyBettors } = require('../services/pendingBettors');

  const week = await Week.findById(weekId).lean();
  if (!week) return null;

  const [matches, players, bets, exclusions] = await Promise.all([
    Match.find({ weekId }, '_id fullDate team1 team2 postponed').lean(),
    // רק חברי הליגה הפרטית של השבוע
    User.find({ role: { $nin: ['admin', 'bot'] }, ...(week.privateLeagueId ? { _id: { $in: await require('../services/leagueScope').memberIds(week.privateLeagueId) } } : {}) }, 'name pushSettings').lean(),
    Bet.find({ weekId }, 'userId matchId').lean(),
    MonthExclusion.find({ month: week.month, season: week.season, ...(week.privateLeagueId ? { privateLeagueId: week.privateLeagueId } : {}) }, 'userId').lean()
  ]);

  // נעילה לפי משחק: הבדיקה היא על המשחק הקרוב בשבוע (או המשחקים, כשכמה
  // מתחילים יחד) - מי שלא הימר עליו. נעילת שבוע: כל המשחקים ננעלים יחד,
  // ולכן הבדיקה היא על כל השבוע
  const { lockModeOf, matchLockAt } = require('../services/betLock');
  const { nextSlot } = require('../services/lockReminder');
  let checked = matches;
  let slot = null;
  if (allOpen) {
    const { isMatchOpen } = require('../services/betLock');
    checked = matches.filter((m) => isMatchOpen(week, m, matches, Date.now()));
  } else if (lockModeOf(week) === 'match') {
    const now = Date.now();
    const open = matches
      .map((m) => ({ id: String(m._id), at: matchLockAt(week, m, matches) }))
      .filter((m) => m.at != null && m.at > now);
    slot = nextSlot(open);
    const ids = new Set(slot ? slot.ids : []);
    checked = matches.filter((m) => ids.has(String(m._id)));
  }

  const classified = classifyBettors(players, checked.map((m) => m._id), bets, exclusions);
  // כל המשחקים כבר התחילו - אין על מה להזכיר
  if (allOpen ? !checked.length : lockModeOf(week) === 'match' && !slot) {
    classified.complete = [...classified.complete, ...classified.pending];
    classified.pending = [];
    classified.reachable = 0;
  }

  return {
    week,
    matchesById: new Map(matches.map((m) => [String(m._id), m])),
    slot: slot ? { at: slot.deadline, matches: checked.map((m) => ({ _id: m._id, team1: m.team1, team2: m.team2 })) } : null,
    perMatch: lockModeOf(week) === 'match',
    ...classified
  };
};

// מנהל ראשי, או מנהל הליגה של השבוע
const { requireLeagueManager, fromWeekParam } = require('../middleware/leagueManager');
const weekManager = requireLeagueManager(fromWeekParam('weekId'));

// רשימה בלבד, בלי לשלוח דבר
router.get('/pending-bettors/:weekId', weekManager, async (req, res) => {
  try {
    const data = await loadPending(req.params.weekId);
    if (!data) return res.status(404).json({ message: 'השבוע לא נמצא' });
    res.json({
      week: { _id: data.week._id, name: data.week.name, month: data.week.month, season: data.week.season },
      matchCount: data.matchCount,
      perMatch: data.perMatch,
      slot: data.slot,
      reachable: data.reachable,
      pending: data.pending,
      complete: data.complete,
      notRegistered: data.notRegistered
    });
  } catch (error) {
    console.error('pending-bettors error:', error);
    res.status(500).json({ message: error.message });
  }
});

// תזכורת למי שלא הימר. בלי userIds - לכל מי שחסר וניתן להשגה; עם - לתת-קבוצה
// בלבד. משמשת את המסך וגם את הכפתור שבהתראה למנהל (services/managerAlert)
const runNudge = async (weekId, { userIds, sentBy, allOpen, hourly } = {}) => {
  const data = await loadPending(weekId, { allOpen });
  if (!data) return null;

  const chosen = Array.isArray(userIds) && userIds.length > 0
    ? new Set(userIds.map(String))
    : null;

  // גם כשנשלחת בחירה מפורשת, היא מסוננת מול רשימת החסרים. כך אי אפשר
  // לדחוף בטעות מישהו שכבר סיים או שאינו רשום לחודש.
  const targets = data.pending.filter(
    (r) => r.canBeNotified && (!chosen || chosen.has(r.userId))
  );

  if (targets.length === 0) return { sent: 0, users: 0, attempted: 0, week: data.week, message: 'אין למי לשלוח' };

  // hourly: מנהל ליגה - לכל היותר פעם בשעה (services/nudgeLimit.js)
  let hour = null;
  if (hourly && data.week.privateLeagueId) {
    const limit = require('../services/nudgeLimit');
    hour = await limit.claim(data.week.privateLeagueId);
    if (!hour.ok) return { limited: true, nextAt: hour.nextAt, sent: 0, users: 0, attempted: 0, week: data.week, message: limit.limitText(hour.nextAt) };
  }

  const { nudgeMessage, fixedNudge } = require('../services/pendingBettors');
  const { matchReminderText } = require('../services/lockReminder');
  const track = require('../services/pushTracking');
  // ברשימת "הודעות שנשלחו": כותרת אחת לכל התזכורת (כל אחד קיבל נוסח אישי)
  const nid = await track.startSent({
    kind: 'nudge', title: '📣 תזכורת למי שלא הימר', body: data.week.name,
    privateLeagueId: data.week.privateLeagueId || null, weekId: data.week._id, sentBy
  });

  // ההודעה אישית: כמה חסר לכל אחד. "לא הימרת" למי שמילא עשרה משחקים
  // מתוך שלושה-עשר נשמע שגוי ומוריד את האמון בהתראות.
  let sent = 0;
  let reached = 0;
  const all = [];
  for (const row of targets) {
    // נעילה לפי משחק: על המשחק הקרוב, בשמו וכמה זמן נשאר לו
    const { title, body } = allOpen ? fixedNudge(data.week) : data.slot
      ? matchReminderText({ missing: row.missingIds.map((id) => data.matchesById.get(id)).filter(Boolean), deadline: data.slot.at })
      : nudgeMessage(data.week, row);
    // מי שחבר בכמה ליגות - עם שם הליגה בכותרת
    const results = await require('../services/leagueNotify').sendToLeagueUsers(
      data.week.privateLeagueId || null, [row.userId], title, body,
      { type: 'nudge', weekId: String(data.week._id), url: '/#/betting', ...(nid ? { nid } : {}) }
    );
    all.push(...results);
    const got = results.reduce((n, r) => n + (r?.sent || 0), 0);
    sent += got;
    if (got > 0) reached++;
  }
  await track.finishSent(nid, all);
  // לא הגיע לאף אחד - השעה לא נחשבת
  if (hour && !reached) await hour.release();

  if (sentBy) {
    const { logAdminAction } = require('../services/auditService');
    logAdminAction(sentBy, 'תזכורת למי שלא הימר', `${data.week.name} - ${reached} שחקנים`, { weekId: data.week._id });
  }
  return { sent, users: reached, attempted: targets.length, week: data.week };
};

router.post('/nudge/:weekId', weekManager, require('../services/rateLimit').pushLimit('nudge'), async (req, res) => {
  try {
    const r = await runNudge(req.params.weekId, { userIds: req.body?.userIds, allOpen: req.body?.allOpen === true, hourly: req.authUser?.role !== 'admin', sentBy: req.authUser?._id || req.body?.adminId });
    if (!r) return res.status(404).json({ message: 'השבוע לא נמצא' });
    const { week, ...out } = r;
    if (out.limited) return res.status(429).json(out);
    res.json(out);
  } catch (error) {
    console.error('nudge error:', error);
    res.status(500).json({ message: error.message });
  }
});

// ההתראה הגיעה למכשיר: ה-service worker מדווח עם כתובת הדחיפה של עצמו.
// הכתובת היא מזהה סודי של המכשיר (רק השרת והמכשיר מכירים אותה), ולכן היא
// מספיקה כהוכחה בלי פרטי כניסה. nid - אם זו הודעה במעקב ("הודעות שנשלחו")
router.post('/received', async (req, res) => {
  try {
    const r = await require('../services/pushDelivery').recordDelivery({ ...(req.body || {}), sentAt: req.query.s });
    res.json({ ok: r });
  } catch (error) {
    res.json({ ok: false });
  }
});

// הדפדפן החליף את כתובת הדחיפה, וה-service worker מודיע ברקע (בלי פרטי
// כניסה - הכתובת הישנה היא ההוכחה). services/pushResubscribe.js
router.post('/resubscribe', async (req, res) => {
  try {
    const r = await require('../services/pushResubscribe').resubscribe(req.body || {});
    res.status(r.ok ? 200 : r.reason === 'invalid' ? 400 : 404).json(r);
  } catch (error) {
    res.status(500).json({ ok: false });
  }
});

// אחרי "בדיקה": האם המכשיר אישר שההתראה הגיעה (מנהל ראשי בלבד)
router.get('/delivery/:userId', async (req, res) => {
  try {
    if (req.authUser?.role !== 'admin') return res.status(403).json({ message: 'רק למנהל' });
    const since = new Date(Number(req.query.since) || 0);
    const u = await User.findById(req.params.userId, 'name pushSettings').lean();
    if (!u) return res.status(404).json({ message: 'לא נמצא' });
    const at = u.pushSettings?.lastDeliveredAt || null;
    res.json({ delivered: !!at && new Date(at) >= since, at, devices: getUserSubscriptions(u).length, lostAt: u.pushSettings?.lostAt || null });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// לחיצה על התראה במעקב (ה-service worker שולח, בלי פרטי כניסה - החתימה מספיקה)
router.post('/click', async (req, res) => {
  try {
    const ok = await require('../services/pushTracking').recordClick(req.body || {});
    res.json({ ok });
  } catch (error) {
    res.json({ ok: false });
  }
});

// "לשלוח להם תזכורת" מתוך ההתראה למנהל (services/managerAlert)
router.post('/manager-nudge', async (req, res) => {
  try {
    const r = await require('../services/managerAlert').nudgeFromAlert(req.body || {}, runNudge);
    res.status(r.status || 200).json(r);
  } catch (error) {
    console.error('manager-nudge error:', error);
    res.status(500).json({ ok: false, message: error.message });
  }
});

// הודעות שנשלחו: לכמה הגיעו ומי לחץ. מנהל ראשי - בליגה שנבחרה בפאנל (או
// הכל); מנהל ליגה - רק בליגה שלו (X-League)
const { fromCurrentLeague } = require('../middleware/leagueManager');
router.get('/sent', requireLeagueManager(fromCurrentLeague()), async (req, res) => {
  try {
    const SentPush = require('../models/SentPush');
    const isAdmin = req.authUser?.role === 'admin';
    const lg = req.managerLeagueId || (req.league?.all ? null : req.league?.id);
    const q = isAdmin && !lg ? {} : { privateLeagueId: isAdmin ? { $in: [lg, null] } : lg };
    const rows = await SentPush.find(q).sort({ createdAt: -1 }).limit(40).lean();
    const ids = new Set();
    for (const r of rows) { r.reached.forEach((x) => ids.add(String(x))); r.clicks.forEach((c) => ids.add(String(c.userId))); }
    const names = new Map((await User.find({ _id: { $in: [...ids] } }, 'name').lean()).map((u) => [String(u._id), u.name]));
    res.json(rows.map((r) => {
      const clicked = new Set(r.clicks.map((c) => String(c.userId)));
      // מי ששלח את ההודעה מקבל אותה גם בעצמו (הוא גם שחקן), אבל הוא לא
      // אמור ללחוץ על ההודעה של עצמו - הוא לא נספר באחוזים
      const reached = r.reached.filter((x) => !r.sentBy || String(x) !== String(r.sentBy));
      return {
        _id: r._id, kind: r.kind, title: r.title, body: r.body, createdAt: r.createdAt, sentByName: r.sentByName,
        allLeagues: !r.privateLeagueId, devices: r.devices,
        reached: reached.length,
        delivered: r.receipts ? (r.delivered || []).length : null,
        clicked: reached.filter((x) => clicked.has(String(x))).map((x) => names.get(String(x)) || '?'),
        notClicked: reached.filter((x) => !clicked.has(String(x))).map((x) => names.get(String(x)) || '?')
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Route לבדיקה
router.get('/check', requireAdmin, checkRoute);

module.exports = router;
// לשירותי רקע (services/managerAlert)
module.exports.loadPending = loadPending;
module.exports.runNudge = runNudge;