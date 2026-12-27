// public/service-worker.js

console.log('🔧 Service Worker loading...');

// גרסה - שנה את זה כדי לאלץ עדכון
const CACHE_VERSION = 'v1.3.9'; // חיבור מחדש להתראות כשהדפדפן מחליף כתובת
const CACHE_NAME = `football-betting-${CACHE_VERSION}`;

// ========================================
// 📴 בלי קליטה
// ========================================
// האפליקציה נפתחת גם בלי רשת (למשל באצטדיון) ומציגה את הנתונים האחרונים
// שנטענו. שני קאשים:
//   SHELL - הדף והקבצים של האפליקציה. הדף: רשת קודם (כך שגרסה חדשה תמיד
//           מגיעה כשיש רשת), ומהקאש רק כשאין. קבצי JS/CSS עם hash בשם לא
//           משתנים לעולם, ולכן מהקאש קודם.
//   API   - תשובות GET מהשרת: רשת קודם, ומהקאש רק כשאין רשת. נמחק ביציאה
//           מהחשבון (App.js), כדי שמשתמש אחר באותו מכשיר לא יראה אותן.
const SHELL_CACHE = 'gamball-shell-v1';
const API_CACHE = 'gamball-api-v1';
// מה שה-service worker צריך כדי להירשם מחדש להתראות בלי האפליקציה פתוחה
// (כתובת השרת, מפתח ה-VAPID והכתובת האחרונה). האפליקציה כותבת (pushSync.js)
const PUSH_META_CACHE = 'gamball-push-meta';
const PUSH_META_URL = '/__push-meta';
const KEEP = [CACHE_NAME, SHELL_CACHE, API_CACHE, PUSH_META_CACHE];
const SHELL_FILES = ['/', '/manifest.json', '/logo192.png', '/gamball-logo.jpeg', '/gamball-intro-v1.mp4', '/favicon-32x32.png'];

// התקנת Service Worker
self.addEventListener('install', (event) => {
  console.log('✅ Service Worker installed - v1.3.0 (offline)');
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(SHELL_FILES.map((u) => cache.add(u).catch(() => {}))))
      .catch(() => {})
  );
  self.skipWaiting(); // מיד להפעיל את ה-SW החדש
});

// הפעלת Service Worker
self.addEventListener('activate', (event) => {
  console.log('✅ Service Worker activated - v1.2.0');
  event.waitUntil(
    // נקה cache ישנים
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (!KEEP.includes(cacheName)) {
            console.log('🗑️ Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      // תפוס שליטה על כל הלקוחות
      return self.clients.claim();
    })
  );
});

// כותרות שאסור להחזיר מתשובה שמורה: טוקן שהתחדש לפני שעות היה מחליף את
// הטוקן הנוכחי, וסטטוס הזדהות ישן היה מוציא את המשתמש מהחשבון
const STRIP_FROM_CACHED = ['x-auth-token', 'x-auth-status'];
const fromCache = (res) => {
  const headers = new Headers(res.headers);
  STRIP_FROM_CACHED.forEach((h) => headers.delete(h));
  headers.set('X-From-Cache', '1');
  return res.blob().then((body) => new Response(body, { status: res.status, statusText: res.statusText, headers }));
};

// מתי נשמרה תשובה מהשרת. כותרת Date של תשובת CORS לא נגישה לדף, ולכן
// הפתיחה החמה (warmStart.js) קוראת את הזמן מכאן
const stamped = async (res) => {
  const headers = new Headers(res.headers);
  headers.set('X-Cached-At', String(Date.now()));
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
};

// מצב חי ("הטבלה עכשיו", תוצאות חיות) לא מוגש מהקאש אחרי כמה דקות: בלי רשת
// עדיף לא להציג אותו מאשר להציג משחק שנגמר אתמול כאילו הוא מתנהל
const LIVE_MAX_AGE_MS = 5 * 60 * 1000;
const staleLive = (url, res) => /\/api\/external\/live(-table)?\//.test(url)
  && !(Date.now() - Number(res.headers.get('X-Cached-At') || 0) <= LIVE_MAX_AGE_MS);

const networkFirst = async (request, cacheName, cacheKey) => {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res && res.ok) {
      const toStore = cacheName === API_CACHE ? stamped(res.clone()) : Promise.resolve(res.clone());
      toStore.then((r) => cache.put(cacheKey || request, r)).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = await cache.match(cacheKey || request);
    if (hit && !staleLive(request.url, hit)) return cacheName === API_CACHE ? fromCache(hit) : hit;
    throw err;
  }
};

// פתיחת האפליקציה. iOS סוגר אותה כמעט מיד ברקע, וכל חזרה מורידה את הדף
// מחדש. מחכים לרשת רק רגע קצר: תשובה מהירה - מצוין (גרסה עדכנית), ואם
// לא - הדף השמור מוצג מיד והרשת ממשיכה ברקע ומעדכנת את המטמון לפעם הבאה.
// גרסה חדשה שפוספסה כך מתגלה תוך שניות (רצועת "עדכן", appVersion.js)
const NAV_WAIT_MS = 700;

// הדף השמור שימושי רק אם גם הקבצים שהוא טוען שמורים: אחרי דיפלוי הקבצים
// הישנים נמחקים מהשרת, ודף ישן בלי הקבצים שלו היה נפתח ריק
const usableShell = async (cache) => {
  const hit = await cache.match('/');
  if (!hit) return null;
  try {
    const html = await hit.clone().text();
    const assets = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map((m) => m[1]);
    if (!assets.length) return null;
    const found = await Promise.all(assets.map((a) => cache.match(a)));
    return found.every(Boolean) ? hit : null;
  } catch (e) { return null; }
};
const navigate = async (event) => {
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(event.request).then((res) => {
    if (res && res.ok) cache.put('/', res.clone()).catch(() => {});
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  const cached = await usableShell(cache);
  if (!cached) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_WAIT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first && first.ok) return first;
  } catch (e) { /* אין רשת */ }
  return cached;
};

const cacheFirst = async (request) => {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
  return res;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // פתיחת האפליקציה: הרשת אם היא מהירה, ואחרת מיד הדף השמור
  if (req.mode === 'navigate') {
    event.respondWith(navigate(event));
    return;
  }

  if (url.origin === self.location.origin) {
    // בדיקת גרסה חדשה (appVersion.js) - תמיד ישר לרשת, בלי קאש
    if (url.pathname === '/' || url.pathname === '/index.html') return;
    if (url.pathname.startsWith('/assets/')) { event.respondWith(cacheFirst(req)); return; }
    // הפתיח: לא משתנה (גרסה בשם הקובץ), אז מהקאש מיד
    if (/^\/gamball-intro-.*\.mp4$/.test(url.pathname)) { event.respondWith(cacheFirst(req)); return; }
    if (/\.(png|jpe?g|ico|svg|json|webp)$/.test(url.pathname)) {
      event.respondWith(networkFirst(req, SHELL_CACHE));
    }
    return;
  }

  // נתונים מהשרת
  if (url.pathname.includes('/api/') && !url.pathname.includes('/api/auth/login')) {
    // המפתח הוא הכתובת בלבד, בלי הכותרות
    event.respondWith(networkFirst(req, API_CACHE, req.url));
  }
});

// ========================================
// 🔔 טיפול בהתראות Push - החלק החשוב!
// ========================================

self.addEventListener('push', (event) => {
  console.log('🔔 [SW] ========================================');
  console.log('🔔 [SW] Push event received!');
  console.log('🔔 [SW] Event:', event);
  
  let data = {
    title: 'התראה חדשה',
    body: 'יש לך הודעה חדשה',
    icon: '/logo192.png',
    badge: '/notif/badge.png',
    data: {}
  };

  // נסה לקרוא את הנתונים
  if (event.data) {
    try {
      const parsedData = event.data.json();
      console.log('🔔 [SW] Parsed data:', parsedData);
      data = { ...data, ...parsedData };
    } catch (error) {
      console.error('🔔 [SW] Error parsing push data:', error);
      console.log('🔔 [SW] Raw data:', event.data.text());
    }
  } else {
    console.log('🔔 [SW] No data in push event');
  }

  console.log('🔔 [SW] Notification data:', data);

  // הצג התראה
  const notificationOptions = {
    body: data.body,
    icon: data.icon || '/logo192.png',
    badge: data.badge || '/notif/badge.png',
    vibrate: data.vibrate || [200, 100, 200],
    tag: data.tag || 'default',
    data: data.data || {},
    requireInteraction: false, // ההתראה תיסגר אוטומטית
    actions: data.actions || [],
    silent: false // עם צליל
  };

  // ✅ ✅ ✅ הוספת תמיכה בתמונות! ✅ ✅ ✅
  if (data.data && data.data.imageUrl) {
    notificationOptions.image = data.data.imageUrl;
    console.log('🖼️ [SW] Adding image to notification:', data.data.imageUrl);
  } else if (data.image) {
    // Fallback למקרה שהתמונה מגיעה ישירות
    notificationOptions.image = data.image;
    console.log('🖼️ [SW] Adding image to notification (fallback):', data.image);
  } else {
    console.log('ℹ️ [SW] No image provided');
  }

  console.log('🔔 [SW] Showing notification:', data.title);
  console.log('🔔 [SW] Options:', notificationOptions);

  // "הגיע למכשיר": מדווחים לשרת שההתראה התקבלה כאן, עם כתובת הדחיפה של
  // המכשיר הזה (השרת מזהה לפיה את המשתמש). לא מעכב את ההצגה, ושגיאה נבלעת
  const d = data.data || {};
  const receipt = d.recvUrl
    ? self.registration.pushManager.getSubscription()
      .then((sub) => sub && fetch(d.recvUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, nid: d.nid || null })
      }))
      .catch(() => {})
    : Promise.resolve();

  event.waitUntil(Promise.all([receipt,
    self.registration.showNotification(data.title, notificationOptions)
      .then(() => {
        console.log('✅ [SW] Notification shown successfully');
      })
      .catch(error => {
        // דפדפן שדוחה חלק מהאפשרויות (תמונה, כפתורים, רטט - קרה בדפדפן של
        // סמסונג) - ההתראה לא הוצגה בכלל, והשרת חשב שהיא נשלחה. ניסיון שני
        // עם הבסיס בלבד
        console.error('❌ [SW] Error showing notification, retrying plain:', error);
        return self.registration.showNotification(data.title, {
          body: data.body,
          icon: '/logo192.png',
          tag: data.tag || 'default',
          data: data.data || {}
        });
      })
      .catch(error => console.error('❌ [SW] Plain notification failed too:', error))
  ]));
  
  console.log('🔔 [SW] ========================================');
});

// טיפול בלחיצה על התראה
// הדפדפן החליף את כתובת הדחיפה של המכשיר (או ביטל אותה). בלי הטיפול הזה
// השרת נשאר עם הכתובת הישנה עד שהשחקן פותח את האפליקציה, וההתראות לא מגיעות.
// כאן נרשמים מחדש ומודיעים לשרת מיד, ברקע. לא כל דפדפן מפעיל את האירוע
// (כרום באנדרואיד לא תמיד) - ואז הסנכרון בפתיחת האפליקציה עדיין מתקן.
const readPushMeta = () => caches.open(PUSH_META_CACHE)
  .then((c) => c.match(PUSH_META_URL)).then((r) => (r ? r.json() : null)).catch(() => null);
const b64ToBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (ch) => ch.charCodeAt(0));
};
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const meta = await readPushMeta();
    if (!meta || !meta.api) return;
    const oldEndpoint = (event.oldSubscription && event.oldSubscription.endpoint) || meta.endpoint;
    if (!oldEndpoint) return;
    let sub = event.newSubscription || await self.registration.pushManager.getSubscription();
    if (!sub && meta.key) {
      sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(meta.key) });
    }
    if (!sub || sub.endpoint === oldEndpoint) return;
    const res = await fetch(meta.api + '/notifications/resubscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldEndpoint, subscription: sub.toJSON() })
    });
    if (res.ok) {
      const c = await caches.open(PUSH_META_CACHE);
      await c.put(PUSH_META_URL, new Response(JSON.stringify({ ...meta, endpoint: sub.endpoint }), { headers: { 'Content-Type': 'application/json' } }));
    }
    console.log('🔁 [SW] pushsubscriptionchange →', res.status);
  })().catch((e) => console.warn('🔁 [SW] resubscribe failed:', e)));
});

self.addEventListener('notificationclick', (event) => {
  console.log('👆 [SW] Notification clicked:', event.notification);
  
  event.notification.close();

  // לחיצה על כפתור בהתראה מובילה ליעד של אותו כפתור. ה-service worker לא
  // מכיר את סוגי ההתראות - השרת שולח מפה מ-action ליעד, וכאן רק קוראים בה
  const data = event.notification.data || {};

  // הודעה של מנהל במעקב: רושמים את הלחיצה (מסך "הודעות שנשלחו"). לא מחכים
  // לתשובה - ההתראה נפתחת כרגיל גם אם זה נכשל
  if (data.nid && data.clickUrl && data.uid && data.ct) {
    event.waitUntil(fetch(data.clickUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nid: data.nid, uid: data.uid, ct: data.ct })
    }).catch(() => {}));
  }

  // "לשלוח להם תזכורת" בהתראה למנהל: נשלח מכאן בלי לפתוח את האפליקציה,
  // ואחר כך התראת אישור קצרה
  if (event.action === 'nudge' && data.nudge && data.nudge.url) {
    const n = data.nudge;
    event.waitUntil(
      fetch(n.url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weekId: n.weekId, uid: n.uid, deadline: n.deadline, t: n.t })
      })
        .then((r) => r.json().catch(() => ({})).then((j) => ({ ok: r.ok && j.ok, j })))
        .catch(() => ({ ok: false, j: {} }))
        .then(({ ok, j }) => self.registration.showNotification(ok ? '✅ ' + (j.message || 'התזכורת נשלחה') : '⚠️ התזכורת לא נשלחה', {
          body: ok ? '' : 'אפשר לשלוח מהאפליקציה, במסך "לא הימרו"',
          icon: '/logo192.png', badge: '/notif/badge.png', tag: 'manager-nudge-' + n.weekId, data: { url: data.url || '/' }
        }))
    );
    return;
  }

  const actionUrl = event.action ? data.actionUrls?.[event.action] : null;

  // פתח את האפליקציה או עבור לעמוד מסוים
  const urlToOpen = actionUrl || data.url || '/';

  // קישור החוצה (תזכורת תשלום - קבוצת הביט): חלון חדש, בלי לנווט את האפליקציה
  if (/^https?:\/\//.test(urlToOpen) && !urlToOpen.startsWith(self.location.origin)) {
    event.waitUntil(clients.openWindow ? clients.openWindow(urlToOpen) : Promise.resolve());
    return;
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(windowClients => {
        // בדוק אם יש כבר חלון פתוח
        for (let client of windowClients) {
          if (client.url.includes(self.registration.scope) && 'focus' in client) {
            console.log('🔄 [SW] Focusing existing window');
            return client.focus().then(client => {
              if (urlToOpen !== '/') {
                client.navigate(urlToOpen);
              }
              return client;
            });
          }
        }
        
        // פתח חלון חדש
        if (clients.openWindow) {
          console.log('🆕 [SW] Opening new window:', urlToOpen);
          return clients.openWindow(urlToOpen);
        }
      })
  );
});

// טיפול בסגירת התראה
self.addEventListener('notificationclose', (event) => {
  console.log('❌ [SW] Notification closed:', event.notification.tag);
});

console.log('✅ Service Worker v1.2.0 loaded successfully with notification actions!');