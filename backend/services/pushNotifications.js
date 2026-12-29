const webpush = require('web-push');
const { IS_STAGING } = require('./environment');
const User = require('../models/User');
const { styleFor, iconFor, BADGE } = require('./notificationStyle');
const { trackedFor, publicApi } = require('./pushTracking');

console.log('🔔 [PUSH SERVICE] ========================================');
console.log('🔔 [PUSH SERVICE] Initializing Push Notifications Service...');
console.log('🔔 [PUSH SERVICE] Backward compatible - supports both models');
console.log('🔔 [PUSH SERVICE] ========================================');

// קריאת VAPID Keys
const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;

console.log('🔑 [PUSH SERVICE] Checking VAPID keys...');
console.log('🔑 [PUSH SERVICE] VAPID_PUBLIC_KEY exists:', !!vapidPublicKey);
console.log('🔑 [PUSH SERVICE] VAPID_PRIVATE_KEY exists:', !!vapidPrivateKey);

if (!vapidPublicKey || !vapidPrivateKey) {
  console.error('❌ [PUSH SERVICE] ERROR: VAPID keys not found!');
  throw new Error('VAPID keys not configured');
}

const vapidKeys = {
  publicKey: vapidPublicKey,
  privateKey: vapidPrivateKey
};

webpush.setVapidDetails(
  'mailto:admin@footballbetting.com',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);

console.log('✅ [PUSH SERVICE] Web Push configured successfully');
console.log('🔔 [PUSH SERVICE] ========================================');

// 🔧 פונקציית עזר - מחזירה את כל ה-subscriptions (תומך בשני המבנים)
// מכשיר אחד יכול להופיע פעמיים ברשימה אם אותה כתובת נשמרה שוב. שליחה לכל
// איבר בנפרד הייתה מגיעה לאותו מכשיר פעמיים
const byEndpoint = (subscriptions) => {
  const seen = new Set();
  return subscriptions.filter((sub) => {
    const endpoint = sub?.endpoint;
    if (!endpoint || seen.has(endpoint)) return false;
    seen.add(endpoint);
    return true;
  });
};

function getUserSubscriptions(user) {
  if (user.pushSettings?.subscriptions && Array.isArray(user.pushSettings.subscriptions)) {
    return byEndpoint(user.pushSettings.subscriptions);
  }
  
  if (user.pushSettings?.subscription) {
    return [user.pushSettings.subscription];
  }
  
  return [];
}

// 404/410 משירות ה-push אומרים שהמנוי מת סופית ולא יחזור. אם לא מוחקים אותו,
// המשתמש נשאר מסומן "רשום להתראות" לנצח בזמן שכלום לא מגיע אליו - וזה בדיוק
// מה שהסתיר תקלה שבה כל ההתראות נכשלו בלי שאיש שם לב.
async function removeDeadSubscriptions(user, deadEndpoints) {
  if (!deadEndpoints || deadEndpoints.length === 0) return 0;

  const before = getUserSubscriptions(user).length;
  require('./pushResubscribe').rememberGone(user, deadEndpoints);

  if (Array.isArray(user.pushSettings?.subscriptions)) {
    user.pushSettings.subscriptions = user.pushSettings.subscriptions.filter(
      (s) => !deadEndpoints.includes(s?.endpoint)
    );
  }
  if (user.pushSettings?.subscription && deadEndpoints.includes(user.pushSettings.subscription.endpoint)) {
    user.pushSettings.subscription = null;
  }

  const remaining = getUserSubscriptions(user).length;
  // בלי מכשירים פעילים ההגדרה צריכה לשקף את המציאות, כדי שהמשתמש יראה
  // שההתראות כבויות ויוכל להירשם מחדש
  if (remaining === 0) user.pushSettings.enabled = false;
  // המכשיר האחרון התנתק: נרשם מתי, והמנהל מקבל התראה (פעם ב-12 שעות לשחקן)
  const lostAll = before > 0 && remaining === 0;
  if (lostAll) {
    user.pushSettings.lostAt = new Date();
    user.pushSettings.lostCount = (user.pushSettings.lostCount || 0) + 1;
  }

  await user.save();
  console.log(`🗑️ [PUSH] ${user.name}: removed ${before - remaining} dead subscription(s), ${remaining} left`);
  if (lostAll) require('./pushLost').alertAdmins(user).catch((e) => console.warn('⚠️ [PUSH] התראה על מכשיר שהתנתק:', e.message));
  return before - remaining;
}

const deadEndpointsFrom = (errors) =>
  errors.filter((e) => e.statusCode === 404 || e.statusCode === 410).map((e) => e.endpoint).filter(Boolean);

/**
 * ✅ NEW: העלאת תמונה ל-ImgBB
 */
async function uploadImageToImgBB(base64Image) {
  try {
    console.log('📤 [UPLOAD] Uploading image to ImgBB...');
    
    // הסר data:image prefix אם קיים
    const base64Data = base64Image.includes(',') 
      ? base64Image.split(',')[1] 
      : base64Image;
    
    const formData = new URLSearchParams();
    formData.append('image', base64Data);
    
    const key = process.env.IMGBB_API_KEY;
    if (!key) throw new Error('IMGBB_API_KEY not configured');
    const response = await fetch(`https://api.imgbb.com/1/upload?key=${key}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString()
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ [UPLOAD] ImgBB error:', errorText);
      throw new Error('Failed to upload image to ImgBB');
    }
    
    const data = await response.json();
    console.log('✅ [UPLOAD] Image uploaded successfully:', data.data.url);
    
    return data.data.url;
  } catch (error) {
    console.error('❌ [UPLOAD] Upload failed:', error);
    throw error;
  }
}

/**
 * שליחת התראה למכשיר אחד
 */
// errorSink - מערך אופציונלי שאליו נאספות שגיאות השליחה. בלעדיו השגיאה
// נבלעת בלוג בלבד, וזו הסיבה שכשל מתמשך בשליחה יכול לעבור מתחת לרדאר.
// WebKit לא מממש את image בהתראות. סאפרי תומך ב-body, tag, icon, data
// ו-silent בלבד - לא ב-image, לא ב-badge, לא ב-vibrate ולא ב-actions.
//
// לכן שליחת תמונה למכשיר אפל היא סתם משקל: היא לעולם לא תוצג. היא
// נשארת ב-data, שם היא כן משמשת - האפליקציה מציגה אותה בפתיחה.
const APPLE_PUSH_HOST = 'web.push.apple.com';

// מה שאפל לא מממשת נחתך בדרך אליה. זה לא רק ניקיון: ל-Web Push יש תקרת
// payload של כ-4KB, וכפתורים ומערכי רטט שלעולם לא יוצגו תופסים ממנה מקום
const APPLE_UNSUPPORTED = ['image', 'badge', 'vibrate', 'actions'];

// recvUrl: לאן ה-service worker מדווח שההתראה הגיעה למכשיר
// (/notifications/received). בלי כתובת ציבורית (פיתוח מקומי) - אין דיווח
const withReceipt = (payload) => {
  const api = publicApi();
  if (!api || !payload || typeof payload !== 'object') return payload;
  return { ...payload, data: { ...(payload.data || {}), recvUrl: `${api}/notifications/received?s=${Date.now()}` } };
};

const payloadFor = (subscription, payload) => {
  const endpoint = subscription?.endpoint || '';
  payload = withReceipt(payload);
  if (!endpoint.includes(APPLE_PUSH_HOST)) return payload;

  const rest = { ...payload };
  for (const key of APPLE_UNSUPPORTED) delete rest[key];
  return rest;
};

async function sendNotification(subscription, payload, errorSink = null) {
  // מנוי ישן עם כתובת שהיא לא שירות דחיפה - לא פונים אליה (services/pushEndpoint)
  if (!require('./pushEndpoint').validEndpoint(subscription?.endpoint)) {
    if (errorSink) errorSink.push({ statusCode: null, detail: 'unsupported push endpoint', endpoint: null, endpointHost: null });
    return false;
  }
  // שרת הניסוי לא שולח לאף מכשיר שלא נרשם אצלו, גם אם מנוי אמיתי הגיע
  // למסד שלו איכשהו. ההעתקה ממילא מוחקת את המנויים - זו רשת ביטחון שנייה
  if (IS_STAGING && subscription?.env !== 'staging') {
    console.log('🧪 [PUSH] סביבת ניסוי - לא נשלח למכשיר שלא נרשם בניסוי');
    if (errorSink) errorSink.push({ statusCode: null, detail: 'staging: device not registered in staging', endpoint: subscription?.endpoint || null, endpointHost: null });
    return false;
  }
  try {
    console.log('📤 [PUSH] Sending notification...');

    // urgency high: בלי זה אנדרואיד במצב שינה (Doze) יכול לעכב את ההתראה בשעות.
    // TTL של יום: התראה ישנה מיום שלם כבר לא רלוונטית
    await webpush.sendNotification(subscription, JSON.stringify(payloadFor(subscription, payload)), { urgency: 'high', TTL: 24 * 60 * 60 });

    console.log(`✅ [PUSH] Sent successfully → ${(subscription?.endpoint || '').replace(/^https?:\/\//, '').split('/')[0]}`);
    return true;
  } catch (error) {
    const statusCode = error.statusCode || null;
    const detail = String(error.body || error.message || '').slice(0, 300);
    console.error(`❌ [PUSH] Error ${statusCode}:`, detail);

    if (errorSink) {
      errorSink.push({
        statusCode,
        detail,
        endpoint: subscription?.endpoint || null,
        endpointHost: (subscription?.endpoint || '').replace(/^https?:\/\//, '').split('/')[0] || null
      });
    }

    if (statusCode === 404 || statusCode === 410) {
      console.log('🗑️ [PUSH] Subscription expired');
    }

    return false;
  }
}

/**
 * 🔧 שליחת התראה לכל המשתמשים - תומך בשני המבנים + תמונות ✅
 */
// onlyUserIds: רק המשתמשים האלה (חברי ליגה פרטית). בלי - כל המשתמשים
async function sendNotificationToAll(title, body, data = {}, imageUrl = null, onlyUserIds = null) {
  try {
    console.log('📢 [PUSH] ========================================');
    console.log('📢 [PUSH] sendNotificationToAll');
    console.log('📢 [PUSH] Title:', title);
    if (imageUrl) {
      console.log('🖼️ [PUSH] With image');
    }
    console.log('📢 [PUSH] ========================================');
    
    // ✅ אם התמונה היא Base64 - העלה ל-ImgBB!
    let finalImageUrl = imageUrl;
    if (imageUrl && imageUrl.startsWith('data:image')) {
      try {
        finalImageUrl = await uploadImageToImgBB(imageUrl);
      } catch (error) {
        console.error('❌ Failed to upload image, continuing without it');
        finalImageUrl = null;
      }
    }
    
    const users = await User.find({
      ...(onlyUserIds ? { _id: { $in: onlyUserIds } } : {}),
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },
        { 'pushSettings.subscription': { $exists: true, $ne: null } }
      ]
    });

    console.log(`📢 [PUSH] Found ${users.length} subscribed users`);

    if (users.length === 0) {
      return {
        success: true,
        sent: 0,
        failed: 0,
        users: 0,
        total: 0
      };
    }

    const payload = {
      title,
      body,
      icon: '/logo192.png',
      badge: BADGE,
      vibrate: [200, 100, 200],
      tag: `broadcast-${Date.now()}`,
      data: {
        ...(data || {}),
        imageUrl: finalImageUrl || undefined
      }
    };

    // ✅ הוסף תמונה ל-payload
    if (finalImageUrl && finalImageUrl.trim()) {
      payload.image = finalImageUrl;
      console.log('🖼️ [PUSH] Image added to payload');
    }

    let totalSent = 0;
    let totalFailed = 0;
    let usersReached = 0;
    let usersFailed = 0;

    const reachedIds = [];
    for (const user of users) {
      const subscriptions = getUserSubscriptions(user);
      console.log(`→ [PUSH] ${user.name}: ${subscriptions.length} device(s)`);
      
      let userSent = 0;
      let userFailedCount = 0;
      const errors = [];
      const userPayload = trackedFor(payload, user._id);

      for (const subscription of subscriptions) {
        const success = await sendNotification(subscription, userPayload, errors);
        if (success) {
          userSent++;
          totalSent++;
        } else {
          userFailedCount++;
          totalFailed++;
        }
      }

      await removeDeadSubscriptions(user, deadEndpointsFrom(errors));

      if (userSent > 0) {
        usersReached++;
        reachedIds.push(user._id);
        console.log(`  ✅ ${user.name}: ${userSent} device(s)`);
      } else if (userFailedCount > 0) {
        usersFailed++;
        console.log(`  ❌ ${user.name}: all ${userFailedCount} device(s) failed`);
      }
    }

    console.log('📢 [PUSH] ========================================');
    console.log(`📢 [PUSH] Results: ${totalSent} devices sent, ${totalFailed} devices failed`);
    console.log(`📢 [PUSH] Users: ${usersReached} reached, ${usersFailed} completely failed`);
    console.log('📢 [PUSH] ========================================');

    return {
      success: true,
      sent: totalSent,
      failed: totalFailed,
      users: usersReached,
      reachedIds,
      usersFailed: usersFailed,
      total: users.length,
      message: `התראה נשלחה ל-${usersReached} משתמשים${usersFailed > 0 ? `, נכשלה ל-${usersFailed} משתמשים` : ''}`
    };
  } catch (error) {
    console.error('❌ [PUSH] Error:', error);
    return {
      success: false,
      error: error.message,
      sent: 0,
      failed: 0
    };
  }
}

/**
 * 🔧 שליחת התראה למשתמשים ספציפיים - תומך בשני המבנים + תמונות ✅
 */
async function sendNotificationToUsers(userIds, title, body, data = {}, imageUrl = null) {
  try {
    console.log('📢 [PUSH] ========================================');
    console.log('📢 [PUSH] sendNotificationToUsers');
    console.log('📢 [PUSH] Users:', userIds);
    if (imageUrl) {
      console.log('🖼️ [PUSH] With image');
    }
    console.log('📢 [PUSH] ========================================');
    
    // ✅ אם התמונה היא Base64 - העלה ל-ImgBB!
    let finalImageUrl = imageUrl;
    if (imageUrl && imageUrl.startsWith('data:image')) {
      try {
        finalImageUrl = await uploadImageToImgBB(imageUrl);
      } catch (error) {
        console.error('❌ Failed to upload image, continuing without it');
        finalImageUrl = null;
      }
    }
    
    const users = await User.find({
      _id: { $in: userIds },
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },
        { 'pushSettings.subscription': { $exists: true, $ne: null } }
      ]
    });

    console.log(`📢 [PUSH] Found ${users.length} users`);

    // קצב הרטט והכפתורים נגזרים מסוג ההתראה, כדי שכל סוג יורגש אחרת
    // ויוביל למקום הנכון באפליקציה
    const style = styleFor(data?.type);

    const payload = {
      title,
      body,
      icon: iconFor(data?.type, data),
      badge: BADGE,
      vibrate: style.vibrate,
      actions: style.actions,
      // ה-tag מזהה את ההתראה על המכשיר: התראה עם tag קיים מחליפה אותו
      // במקום להופיע לידו. dedupeKey הוא חתימת האירוע - אותו שער, אותה
      // שריקת פתיחה - ולכן שליחה כפולה מכל סיבה שהיא נראית כהתראה אחת.
      // בלעדיו (הודעות אדמין, תזכורות) נשאר מזהה ייחודי, כי שתי הודעות
      // כאלה הן באמת שתי הודעות
      tag: data?.dedupeKey ? `evt-${data.dedupeKey}` : `group-${Date.now()}`,
      data: {
        ...(data || {}),
        actionUrls: style.actionUrls,
        imageUrl: finalImageUrl || undefined
      }
    };

    // ✅ הוסף תמונה ל-payload
    if (finalImageUrl && finalImageUrl.trim()) {
      payload.image = finalImageUrl;
      console.log('🖼️ [PUSH] Image added to payload');
    }

    let totalSent = 0;
    let totalFailed = 0;
    let usersReached = 0;
    let usersFailed = 0;

    let totalPurged = 0;

    const reachedIds = [];
    for (const user of users) {
      const subscriptions = getUserSubscriptions(user);
      const errors = [];
      let userSent = 0;
      let userFailedCount = 0;
      const userPayload = trackedFor(payload, user._id);

      for (const subscription of subscriptions) {
        const success = await sendNotification(subscription, userPayload, errors);
        if (success) {
          userSent++;
          totalSent++;
        } else {
          userFailedCount++;
          totalFailed++;
        }
      }

      totalPurged += await removeDeadSubscriptions(user, deadEndpointsFrom(errors));

      if (userSent > 0) {
        usersReached++;
        reachedIds.push(user._id);
        console.log(`  ✅ ${user.name}: ${userSent} device(s)`);
      } else if (userFailedCount > 0) {
        usersFailed++;
        console.log(`  ❌ ${user.name}: all ${userFailedCount} device(s) failed`);
      }
    }

    console.log('📢 [PUSH] ========================================');
    console.log(`📢 [PUSH] Results: ${totalSent} devices sent, ${totalFailed} devices failed`);
    console.log(`📢 [PUSH] Users: ${usersReached} reached, ${usersFailed} completely failed`);
    console.log('📢 [PUSH] ========================================');

    return {
      success: true,
      sent: totalSent,
      failed: totalFailed,
      purged: totalPurged,
      users: usersReached,
      reachedIds,
      usersFailed: usersFailed,
      total: users.length
    };
  } catch (error) {
    console.error('❌ [PUSH] Error:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * 🔧 שליחת התראת הפעלת שבוע - תומך בשני המבנים + תמונות ✅
 */
async function sendWeekActivationNotification(week, options = {}) {
  try {
    console.log('🏆 [PUSH] Week activation notification');

    // Filter out users excluded from this month
    const MonthExclusion = require('../models/MonthExclusion');
    const lgScope = week.privateLeagueId ? { privateLeagueId: week.privateLeagueId } : {};
    const exclusions = await MonthExclusion.find({ month: week.month, season: week.season, ...lgScope });
    const excludedIds = exclusions.map(e => e.userId.toString());
    // רק חברי הליגה הפרטית של השבוע
    const lgMembers = week.privateLeagueId ? await require('./leagueScope').memberIds(week.privateLeagueId) : null;

    const users = (await User.find({
      ...(lgMembers ? { _id: { $in: lgMembers } } : {}),
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },
        { 'pushSettings.subscription': { $exists: true, $ne: null } }
      ]
    })).filter(u => !excludedIds.includes(u._id.toString()));

    if (users.length === 0) {
      return { success: true, sent: 0, users: 0 };
    }

    const { customTitle, customBody, imageUrl } = options;
    
    // ✅ אם התמונה היא Base64 - העלה ל-ImgBB!
    let finalImageUrl = imageUrl;
    if (imageUrl && imageUrl.startsWith('data:image')) {
      try {
        finalImageUrl = await uploadImageToImgBB(imageUrl);
      } catch (error) {
        console.error('❌ Failed to upload image, continuing without it');
        finalImageUrl = null;
      }
    }
    
    // שימוש בהודעה מותאמת אם קיימת, אחרת ברירת מחדל
    const title = customTitle || '🏆 שבוע חדש הופעל!';
    let body;
    if (customBody) {
      body = customBody;
    } else {
      if (week.lockMode === 'match') {
        // כל משחק נסגר בנפרד - מציינים מתי נסגר הראשון
        const first = new Date(week.firstLockAt || week.lockTime)
          .toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', hour: '2-digit', minute: '2-digit' });
        body = `${week.name} נפתח להימורים!\n⏰ כל משחק נסגר כשהוא מתחיל. הראשון: ${first}`;
      } else {
        const lockDate = new Date(week.lockTime);
        const formattedLockTime = lockDate.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });
        body = `${week.name} נפתח להימורים!\n⏰ נעילה: ${formattedLockTime}`;
      }
    }

    const payload = {
      title,
      body,
      icon: '/logo192.png',
      badge: BADGE,
      vibrate: [200, 100, 200, 100, 200],
      tag: `week-${week._id}`,
      data: {
        type: 'week_activated',
        weekId: week._id,
        url: '/#/betting',
        ...(options.nid ? { nid: options.nid } : {})
      }
    };

    // הוספת תמונה אם קיימת
    if (finalImageUrl && finalImageUrl.trim()) {
      payload.image = finalImageUrl;
      payload.data.imageUrl = finalImageUrl;
      console.log('🖼️ [PUSH] Image added to week activation notification');
    }

    let totalSent = 0;
    let usersReached = 0;

    // מי שחבר בכמה ליגות - עם שם הליגה בכותרת
    const { splitMultiLeague, leagueName, prefixed } = require('./leagueNotify');
    const { multi } = await splitMultiLeague(users.map((u) => u._id));
    const lgName = multi.size ? await leagueName(week.privateLeagueId) : null;
    const multiPayload = { ...payload, title: prefixed(lgName, payload.title) };

    const reachedIds = [];
    for (const user of users) {
      const subscriptions = getUserSubscriptions(user);
      const errors = [];
      let userSent = 0;
      const userPayload = trackedFor(multi.has(String(user._id)) ? multiPayload : payload, user._id);
      
      for (const subscription of subscriptions) {
        if (await sendNotification(subscription, userPayload, errors)) {
          userSent++;
          totalSent++;
        }
      }
      
      await removeDeadSubscriptions(user, deadEndpointsFrom(errors));

      if (userSent > 0) { usersReached++; reachedIds.push(user._id); }
    }

    console.log(`🏆 [PUSH] Results: ${totalSent} devices, ${usersReached} users`);

    return {
      success: true,
      sent: totalSent,
      users: usersReached,
      reachedIds,
      total: users.length
    };
  } catch (error) {
    console.error('❌ [PUSH] Error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * route לבדיקה
 */
async function checkRoute(req, res) {
  try {
    const users = await User.find({
      'pushSettings.enabled': true,
      $or: [
        { 'pushSettings.subscriptions.0': { $exists: true } },
        { 'pushSettings.subscription': { $exists: true, $ne: null } }
      ]
    });

    let totalDevices = 0;
    const userList = users.map(u => {
      const subs = getUserSubscriptions(u);
      totalDevices += subs.length;
      return {
        name: u.name,
        username: u.username,
        devices: subs.length
      };
    });

    res.json({
      success: true,
      subscribedUsers: users.length,
      totalDevices: totalDevices,
      users: userList,
      message: 'Push service running - backward compatible'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

console.log('✅ [PUSH SERVICE] Module loaded');
console.log('✅ [PUSH SERVICE] Backward compatible mode');
console.log('🖼️ [PUSH SERVICE] Image support enabled with ImgBB upload');

module.exports = {
  vapidKeys,
  sendNotification,
  removeDeadSubscriptions,
  deadEndpointsFrom,
  sendNotificationToAll,
  sendNotificationToUsers,
  sendWeekActivationNotification,
  uploadImageToImgBB,
  checkRoute
};