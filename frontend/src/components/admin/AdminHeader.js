import React, { useState, useEffect } from 'react';
import { askNotificationPermission } from '../../services/notifyPermission';
import { applyTheme } from '../../themes';
import { toast } from '../../services/toast';
import { HeaderMenu } from '../player/PlayerHeader';
import { HeaderCrest } from '../StadiumDecor';
import { API_URL as API_BASE } from '../../config';

const API_URL = API_BASE;

function AdminHeader({ user, onLogout, onTour }) {
  const [pushEnabled, setPushEnabled] = useState(false);

  useEffect(() => {
    if (user) {
      setTimeout(() => {
        applyTheme(user);
      }, 100);
    }
  }, [user, user?.theme]);

  // בדוק אם push פעיל
  useEffect(() => {
    if (!user || user.username !== 'adielklein') return;
    (async () => {
      try {
        if (!('serviceWorker' in navigator)) return;
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg) return;
        const sub = await reg.pushManager?.getSubscription();
        setPushEnabled(!!sub);
      } catch (e) { /* ignore */ }
    })();
  }, [user]);

  const enablePush = async () => {
    try {
      // 1. בקש הרשאת notifications
      const permission = await askNotificationPermission();
      if (permission !== 'granted') {
        toast.warning('צריך לאשר התראות כדי לקבל עדכונים');
        return;
      }

      // 2. רשום service worker אם אין
      let reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        reg = await navigator.serviceWorker.register('/service-worker.js');
        await navigator.serviceWorker.ready;
      }

      // 3. קבל VAPID public key
      const keyRes = await fetch(`${API_URL}/notifications/vapid-public-key`);
      const { publicKey } = await keyRes.json();

      // 4. Subscribe
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey
      });

      // 5. שמור subscription בשרת
      const saveRes = await fetch(`${API_URL}/notifications/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          subscription: sub,
          hoursBeforeLock: 2
        })
      });

      if (saveRes.ok) {
        setPushEnabled(true);
        toast.success('התראות הופעלו בהצלחה!');
      } else {
        toast.error('שגיאה בשמירת ההתראות');
      }
    } catch (e) {
      console.error('Push subscribe error:', e);
      toast.error('שגיאה בהפעלת התראות: ' + e.message);
    }
  };

  const disablePush = async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        const sub = await reg.pushManager?.getSubscription();
        if (sub) {
          await sub.unsubscribe();
        }
      }
      setPushEnabled(false);
    } catch (e) {
      console.error('Push unsubscribe error:', e);
    }
  };

  // כמו אצל השחקן: כפתור אחד (אות + ☰) ותפריט קטן - התראות, סיור, תצוגה,
  // מעבר לחשבון השחקן ויציאה - במקום שורת כפתורים צפופה
  const extraItems = [
    ...(user?.username === 'adielklein' ? [{
      key: 'push', icon: '🔔', label: 'התראות',
      value: pushEnabled ? '🟢 פעילות' : 'כבויות',
      onClick: () => (pushEnabled ? disablePush() : enablePush())
    }] : []),
    ...(onTour ? [{ key: 'tour', icon: '❔', label: 'איך זה עובד', onClick: onTour }] : [])
  ];

  return (
    <div className="header header--crest" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}>
      {/* אותו סמל מסתובב כמו בכותרת השחקן */}
      <HeaderCrest />
      <div className="container">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', padding: '0.15rem 0' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 style={{ fontSize: 'var(--fs-md)', margin: 0, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              פאנל ניהול
            </h1>
            <div style={{ fontSize: 'var(--fs-xs)', color: 'rgba(255,255,255,0.88)', fontWeight: 600, marginTop: '0.1rem' }}>
              👑 {user?.name || 'מנהל'}
            </div>
          </div>
          <HeaderMenu user={user} onLogout={onLogout} extraItems={extraItems} allowLink />
        </div>
      </div>
    </div>
  );
}

export default AdminHeader;
