import React, { useState, useEffect, useRef } from 'react';
import { toast } from '../services/toast';
import { syncPushSubscription } from '../services/pushSync';
import { askNotificationPermission } from '../services/notifyPermission';
import { pushHelp } from '../services/pushHelp';
import { API_URL as API_BASE } from '../config';

// שורת מתג אחת. הופקה מהמתג שהיה כאן inline, כדי שכל ההתראות ייראו אותו
// דבר במקום שכל אחת תצייר מתג משלה
function ToggleRow({ label, hint, checked, onChange }) {
  return (
    <div
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '0.5rem', padding: '0.4rem 0', cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent'
      }}
    >
      <div style={{ minWidth: 0 }}>
        <label style={{ fontSize: 'var(--fs-xs)', fontWeight: '600', color: 'var(--text-2, #555)', cursor: 'pointer' }}>
          {label}
        </label>
        {hint && (
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', marginTop: '1px' }}>{hint}</div>
        )}
      </div>
      <div style={{
        width: '40px', height: '22px', borderRadius: '11px',
        background: checked ? 'linear-gradient(135deg, #28a745, #20c997)' : '#ccc',
        position: 'relative', transition: 'background 0.3s ease',
        flexShrink: 0
      }}>
        <div style={{
          width: '18px', height: '18px', borderRadius: '50%',
          background: 'var(--surface, #fff)', position: 'absolute', top: '2px',
          left: checked ? '20px' : '2px',
          transition: 'left 0.3s ease',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
        }} />
      </div>
    </div>
  );
}

// התראות אירועים במשחק חי. כולן כבויות כברירת מחדל - נדלקות רק בבחירה
const MATCH_EVENT_ALERTS = [
  { key: 'goalAlerts', label: '⚽ שערים', hint: 'כל שער במשחקי השבוע, וגם שער שבוטל' },
  { key: 'redCardAlerts', label: '🟥 כרטיסים אדומים', hint: 'התראה על הרחקה' },
  { key: 'matchStartAlerts', label: '🏁 תחילת משחק', hint: 'שריקת פתיחה' },
  { key: 'matchEndAlerts', label: '🔚 סיום משחק', hint: 'שריקת סיום והתוצאה' },
  { key: 'lateDramaAlerts', label: '🎭 דרמה בדקה ה-90', hint: 'גול מאוחר שהציל את ההימור שלך - או שבר אותו 😅' }
];

function NotificationSettings({ user, embedded = false }) {
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [hoursBeforeLock, setHoursBeforeLock] = useState(2);
  const [exactScoreAlerts, setExactScoreAlerts] = useState(true);
  // ברירת המחדל כאן זהה לזו שבמסד: כבוי. כך משתמש שטרם בחר לא רואה מתג
  // דלוק שמבטיח התראות שלא יגיעו
  const [eventAlerts, setEventAlerts] = useState({
    goalAlerts: false, redCardAlerts: false, matchStartAlerts: false, matchEndAlerts: false, lateDramaAlerts: false
  });
  const [loading, setLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(embedded);
  const [help, setHelp] = useState(null); // צעדים לתיקון, אחרי הפעלה שנכשלה (pushHelp)

  const API_URL = API_BASE;

  const getUserId = () => {
    if (!user) return null;
    const userId = user._id || user.id;
    if (!userId) return null;
    return userId;
  };

  useEffect(() => {
    if ('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window) {
      setIsSupported(true);
      checkSubscription();
    }
  }, []);

  const checkSubscription = async () => {
    try {
      // הרישום מחדש והסנכרון מול השרת מרוכזים ב-pushSync, שנקרא גם מהמסך
      // הראשי - כאן רק צריך לדעת מה המצב כדי לצייר את המתגים
      const subscription = await syncPushSubscription(user);
      setIsSubscribed(!!subscription);

      // ההגדרות נקראות מהנתיב הייעודי, שמחזיר בדיוק את מה שהמסך שומר.
      // קודם הן נשלפו מרשימת כל המשתמשים, שמחזירה סיכום מקוצר בלי
      // התראות אירועי המשחק - ולכן המתגים נפתחו תמיד ככבויים
      const userId = getUserId();
      if (subscription && userId) {
        const response = await fetch(`${API_URL}/notifications/settings/${userId}`);
        if (response.ok) {
          const saved = await response.json();
          if (saved.hoursBeforeLock) setHoursBeforeLock(saved.hoursBeforeLock);
          setExactScoreAlerts(saved.exactScoreAlerts !== false);
          setEventAlerts({
            goalAlerts: !!saved.goalAlerts,
            redCardAlerts: !!saved.redCardAlerts,
            matchStartAlerts: !!saved.matchStartAlerts,
            matchEndAlerts: !!saved.matchEndAlerts,
            lateDramaAlerts: !!saved.lateDramaAlerts
          });
        }
      }
    } catch (error) {
      console.error('Error checking subscription:', error);
    }
  };

  const urlBase64ToUint8Array = (base64String) => {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  };

  // כל שלב בהפעלה עם גבול זמן. בלי זה כפתור "מפעיל..." נתקע לנצח כשאחד
  // השלבים לא חוזר (קרה באנדרואיד: השרת לא קיבל שום בקשה). בתקלה - הודעה
  // שאומרת מה לבדוק, ודיווח ליומן השרת עם השלב שנכשל
  const STEP_HELP = {
    permission: 'לא התקבלה תשובה לבקשת ההרשאה. נסו שוב',
    worker: 'רכיב ההתראות של האפליקציה לא נטען. סגרו את האפליקציה לגמרי (גם מהאפליקציות האחרונות) ופתחו מחדש',
    key: 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב',
    subscribe: 'הטלפון לא הצליח להירשם לשירות ההתראות. בדקו שכרום מעודכן, שאין לכרום הגבלת סוללה או חיסכון בנתונים, ושיש בטלפון שירותי Google Play',
    save: 'ההרשמה לא נשמרה בשרת. נסו שוב'
  };
  const withTimeout = (promise, ms, step) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error(`timeout:${step}`), { step })), ms))
  ]);
  const reportPushFailure = (step, err) => {
    try {
      fetch(`${API_URL}/logs/client`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'push',
          screen: 'push-subscribe',
          message: `הפעלת התראות נכשלה בשלב ${step}: ${err?.message || err}`,
          url: `${navigator.userAgent} | standalone=${window.matchMedia?.('(display-mode: standalone)').matches} | perm=${typeof Notification !== 'undefined' ? Notification.permission : 'none'}`
        })
      }).catch(() => {});
    } catch (e) { /* בלי דיווח */ }
  };

  const subscribeToPush = async () => {
    setLoading(true);
    setHelp(null);
    let step = 'permission';
    let silent = false; // בקשת ההרשאה לא ענתה, וממשיכים ישר להרשמה
    try {
      const userId = getUserId();
      if (!userId) { toast.error('שגיאה: לא ניתן לזהות את המשתמש'); return; }
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') {
        toast.error('הדפדפן הזה לא תומך בהתראות. פתחו את האפליקציה בכרום (אנדרואיד) או מהמסך הראשי (אייפון)');
        reportPushFailure('support', 'no push support');
        return;
      }

      // יש מצבים (נראה ב-Samsung Internet באפליקציה מותקנת) שבהם בקשת ההרשאה
      // פשוט לא עונה לעולם ולא מוצג שום חלון. במקום להיתקע: אחרי 8 שניות
      // ממשיכים להרשמה עצמה. pushManager.subscribe מבקש את ההרשאה בדרך
      // אחרת משלו, ואם היא באמת חסומה - הוא ייכשל עם שגיאה ברורה
      let permission = await Promise.race([
        askNotificationPermission(),
        new Promise((r) => setTimeout(() => r('no-answer'), 8000))
      ]);
      if (permission === 'no-answer') {
        // לא מדווחים עדיין: אם ההרשמה תצליח, אין כאן תקלה
        silent = true;
        permission = 'granted';
      }
      if (permission !== 'granted') {
        const steps = pushHelp(navigator.userAgent, 'permission');
        if (steps) setHelp(steps);
        else toast.warning(permission === 'denied'
          ? 'ההתראות חסומות. פתחו בהגדרות הטלפון: אפליקציות ← כרום (או האפליקציה) ← התראות, ואפשרו'
          : 'יש לאשר התראות בדפדפן');
        reportPushFailure('permission', permission);
        return;
      }

      step = 'worker';
      const registration = await withTimeout(navigator.serviceWorker.register('/service-worker.js'), 15000, step);
      await withTimeout(navigator.serviceWorker.ready, 15000, step);

      step = 'key';
      const response = await withTimeout(fetch(`${API_URL}/notifications/vapid-public-key`), 30000, step);
      const data = await response.json();
      if (!data.publicKey) { toast.error('שגיאה: חסר VAPID key'); return; }

      step = 'subscribe';
      // הרשמה שכבר קיימת במכשיר - משתמשים בה, ולא מבקשים חדשה
      const old = await registration.pushManager.getSubscription().catch(() => null);
      const subscription = old || await withTimeout(registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(data.publicKey)
      }), 20000, step);

      step = 'save';
      const saveResponse = await withTimeout(fetch(`${API_URL}/notifications/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, subscription, hoursBeforeLock })
      }), 30000, step);

      if (saveResponse.ok) {
        setIsSubscribed(true);
        toast.success('התראות הופעלו בהצלחה!');
      } else {
        throw new Error(`save ${saveResponse.status}`);
      }
    } catch (error) {
      const s = error?.step || step;
      const steps = pushHelp(navigator.userAgent, s);
      if (steps) setHelp(steps);
      else toast.error(STEP_HELP[s] || ('שגיאה בהפעלת התראות: ' + error.message));
      reportPushFailure(s, silent ? `${error?.message || error} (permission prompt never answered)` : error);
    } finally {
      setLoading(false);
    }
  };

  const unsubscribeFromPush = async () => {
    setLoading(true);
    try {
      const userId = getUserId();
      if (!userId) { toast.error('שגיאה: לא ניתן לזהות את המשתמש'); setLoading(false); return; }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      let endpoint = null;
      if (subscription) {
        endpoint = subscription.endpoint;
        await subscription.unsubscribe();
      }

      const response = await fetch(`${API_URL}/notifications/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, endpoint })
      });

      if (response.ok) {
        const result = await response.json();
        setIsSubscribed(false);
        if (result.devicesRemaining > 0) {
          toast.success(`המכשיר הוסר! עוד ${result.devicesRemaining} מכשירים רשומים.`);
        } else {
          toast.success('התראות בוטלו בהצלחה!');
        }
      } else {
        throw new Error('Failed to unsubscribe');
      }
    } catch (error) {
      toast.error('שגיאה בביטול התראות: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const updateSettings = async () => {
    try {
      const userId = getUserId();
      if (!userId) { toast.error('שגיאה: לא ניתן לזהות את המשתמש'); return; }

      const response = await fetch(`${API_URL}/notifications/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, hoursBeforeLock, soundEnabled: true, exactScoreAlerts, ...eventAlerts })
      });

      if (response.ok) toast.success('נשמר ✓');
      else throw new Error('Failed to update');
    } catch (error) {
      toast.error('שגיאה בעדכון הגדרות: ' + error.message);
    }
  };

  // נשמר לבד בכל שינוי (בלי כפתור "שמור"). רק שינוי של המשתמש - לא הטעינה
  // מהשרת; כמה לחיצות מהירות נשמרות פעם אחת
  const touched = useRef(false);
  const touch = (fn) => (v) => { touched.current = true; fn(v); };
  useEffect(() => {
    if (!touched.current || !isSubscribed) return undefined;
    const t = setTimeout(updateSettings, 500);
    return () => clearTimeout(t);
  }, [hoursBeforeLock, exactScoreAlerts, eventAlerts]); // eslint-disable-line react-hooks/exhaustive-deps

  const sendTestNotification = async () => {
    try {
      const userId = getUserId();
      if (!userId) { toast.error('שגיאה: לא ניתן לזהות את המשתמש'); return; }

      const response = await fetch(`${API_URL}/notifications/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId })
      });

      if (response.ok) {
        const result = await response.json();
        toast.success(result.sent > 1 ? `התראת בדיקה נשלחה ל-${result.sent} מכשירים!` : 'התראת בדיקה נשלחה!');
      } else {
        toast.error('שגיאה בשליחת בדיקה');
      }
    } catch (error) {
      toast.error('שגיאה: ' + error.message);
    }
  };

  if (!isSupported) return null;

  return (
    // בתוך דף ההגדרות הרכיב כבר יושב בכרטיס, ומסגרת נוספת סביבו היא
    // קופסה בתוך קופסה. מחוץ לו הוא עומד בזכות עצמו וצריך אותה
    <div style={embedded ? { margin: 0 } : {
      marginBottom: '0.6rem',
      borderRadius: '14px',
      overflow: 'hidden',
      border: '1px solid rgba(0,0,0,0.05)',
      background: 'var(--theme-background)',
      boxShadow: '0 1px 3px rgba(0,0,0,0.04), 0 4px 16px rgba(0,0,0,0.04)'
    }}>
      {/* Header - מוסתר כשהרכיב יושב בתוך דף ההגדרות, שיש לו כותרת משלו */}
      {!embedded && (
      <div
        onClick={() => setShowSettings(!showSettings)}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0.6rem 0.85rem',
          cursor: 'pointer',
          transition: 'background-color 0.2s ease',
          WebkitTapHighlightColor: 'transparent'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ fontSize: 'var(--fs-md)' }}>🔔</span>
          <span style={{ fontWeight: '600', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>התראות תזכורת</span>
          {isSubscribed && (
            <span style={{
              padding: '1px 8px', borderRadius: '20px',
              fontSize: 'var(--fs-xs)', fontWeight: '700',
              background: 'var(--good-bg, #dcfce7)',
              color: 'var(--good-fg, #16a34a)', border: '1px solid #86efac'
            }}>
              פעיל
            </span>
          )}
        </div>
        <span style={{
          fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)',
          transition: 'transform 0.3s ease',
          transform: showSettings ? 'rotate(180deg)' : 'rotate(0deg)',
          display: 'inline-block'
        }}>
          ▼
        </span>
      </div>
      )}

      {/* Expandable settings */}
      {showSettings && (
        <div style={{
          padding: embedded ? 0 : '0 0.85rem 0.75rem',
          animation: 'slideUp 0.25s ease'
        }}>
          {!isSubscribed && (
            <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-2, #444)', margin: '0 0 0.5rem' }}>
              תזכורת לפני שההימורים נסגרים, ועדכונים על שערים ותוצאות במשחקים של השבוע.
            </p>
          )}
          {/* Subscribe/Unsubscribe */}
          <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'center', alignItems: 'center' }}>
            {!isSubscribed ? (
              <button onClick={subscribeToPush} disabled={loading} style={{
                flex: 1, padding: '0.5rem', minHeight: '44px',
                // צבע אחיד ולא מעבר צבע: המעבר לצבע המשני דהה כמעט ללבן
                // בחלק מהערכות, והטקסט הלבן נבלע בו
                background: loading ? 'var(--surface-3, #ccc)' : '#1a6b35',
                color: 'white', border: 'none', borderRadius: '10px',
                fontSize: 'var(--fs-sm)', fontWeight: '700', cursor: loading ? 'wait' : 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
              }}>
                {loading ? '⏳ מפעיל...' : '🔔 הפעל התראות'}
              </button>
            ) : (
              <>
                <span style={{
                  flex: 1, textAlign: 'center',
                  padding: '0.4rem',
                  background: 'var(--good-bg, #dcfce7)',
                  color: 'var(--good-fg, #166534)', borderRadius: '10px',
                  fontSize: 'var(--fs-xs)', fontWeight: '700',
                  border: '1px solid #86efac'
                }}>
                  ✅ פעיל
                </span>
                <button onClick={unsubscribeFromPush} disabled={loading} style={{
                  padding: '0.4rem 0.7rem',
                  background: 'linear-gradient(135deg, #dc3545, #c62828)',
                  color: 'white', border: 'none', borderRadius: '10px',
                  fontSize: 'var(--fs-xs)', fontWeight: '700', cursor: 'pointer'
                }}>
                  {loading ? '⏳' : '📕 בטל'}
                </button>
              </>
            )}
          </div>

          {help && !isSubscribed && (
            <div role="alert" style={{ marginTop: '0.6rem', padding: '0.65rem 0.8rem', borderRadius: '12px', background: 'var(--warn-bg, #fff3cd)', color: 'var(--warn-fg, #7a5200)', fontSize: 'var(--fs-sm)', lineHeight: 1.5 }}>
              <b>🔕 {help.title}</b>
              <ol style={{ margin: '0.35rem 0 0', paddingInlineStart: '1.2rem' }}>
                {help.steps.map((x) => <li key={x} style={{ marginBottom: '0.2rem' }}>{x}</li>)}
              </ol>
            </div>
          )}

          <div style={{ height: '0.5rem' }} />
          {/* ההגדרות מופיעות רק אחרי ההפעלה: לפניה המתגים לא עושים כלום,
              והכפתור שמפעיל אותם היה מתחתיהם */}
          {isSubscribed && (
          <div style={{
            padding: '0.6rem',
            backgroundColor: 'var(--surface-2, #f8f9fc)',
            borderRadius: '10px',
            marginBottom: '0.5rem'
          }}>
            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', marginBottom: '0.5rem' }}>
              קבל התראה לנייד לפני שההימורים נסגרים
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <label style={{ fontSize: 'var(--fs-xs)', fontWeight: '600', color: 'var(--text-2, #555)', flexShrink: 0 }}>
                התראה לפני:
              </label>
              <select
                value={hoursBeforeLock}
                onChange={(e) => touch(setHoursBeforeLock)(Number(e.target.value))}
                className="input"
                style={{
                  flex: 1, fontSize: 'var(--fs-sm)', padding: '0.35rem 0.5rem',
                  borderRadius: '8px', maxWidth: '140px'
                }}
                disabled={loading}
              >
                <option value={0.5}>30 דקות</option>
                <option value={1}>שעה</option>
                <option value={2}>2 שעות</option>
                <option value={3}>3 שעות</option>
                <option value={6}>6 שעות</option>
                <option value={12}>12 שעות</option>
                <option value={24}>יום לפני</option>
              </select>
            </div>

            <ToggleRow
              label="🎯 התראה על ניחוש מדויק"
              checked={exactScoreAlerts}
              onChange={touch(setExactScoreAlerts)}
            />

            <div style={{
              marginTop: '0.5rem', paddingTop: '0.5rem',
              borderTop: '1px solid var(--border, #eee)'
            }}>
              <div style={{ fontSize: 'var(--fs-xs)', fontWeight: '700', color: 'var(--text-3, #888)', marginBottom: '0.2rem' }}>
                אירועים במשחק חי
              </div>
              {MATCH_EVENT_ALERTS.map(({ key, label, hint }) => (
                <ToggleRow
                  key={key}
                  label={label}
                  hint={hint}
                  checked={eventAlerts[key]}
                  onChange={(value) => { touched.current = true; setEventAlerts((prev) => ({ ...prev, [key]: value })); }}
                />
              ))}
            </div>

            {isSubscribed && (
              <div style={{ display: 'flex', gap: '0.3rem' }}>
                <button onClick={() => sendTestNotification()} disabled={loading} style={{
                  flex: 1, padding: '0.35rem',
                  background: 'linear-gradient(135deg, #17a2b8, #138496)',
                  color: 'white', border: 'none', borderRadius: '8px',
                  fontSize: 'var(--fs-xs)', fontWeight: '700', cursor: 'pointer'
                }}>
                  📢 בדיקה
                </button>
              </div>
            )}
          </div>
          )}

          {/* Tips */}
          <div style={{
            marginTop: '0.5rem', padding: '0.5rem',
            background: 'linear-gradient(135deg, #dbeafe, #e0e7ff)',
            borderRadius: '8px', fontSize: 'var(--fs-xs)', color: '#3730a3',
            lineHeight: 1.5
          }}>
            <strong>💡 התקנה:</strong> פתח ב-Chrome/Safari → תפריט → "הוסף למסך הבית"
            <br />
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--info-fg, #6366a1)' }}>
              📱 תמיכה במספר מכשירים - כולם יקבלו התראות!
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationSettings;
