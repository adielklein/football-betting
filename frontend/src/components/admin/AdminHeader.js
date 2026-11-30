import { SwitchAccountButton } from '../LinkedAccounts';
import React, { useState, useEffect } from 'react';
import { askNotificationPermission } from '../../services/notifyPermission';
import { applyTheme } from '../../themes';
import { toast } from '../../services/toast';
import ColorSchemeToggle from '../ColorSchemeToggle';
import { HeaderCrest } from '../StadiumDecor';
import { API_URL as API_BASE } from '../../config';

const API_URL = API_BASE;

function AdminHeader({ user, onLogout }) {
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

  return (
    <div className="header header--crest" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}>
      {/* אותו סמל מסתובב כמו בכותרת השחקן */}
      <HeaderCrest />
      <div className="container">
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.15rem 0'
        }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 style={{
              fontSize: 'var(--fs-md)',
              margin: 0,
              fontWeight: '700',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
              פאנל ניהול
            </h1>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              marginTop: '0.15rem'
            }}>
              <span style={{
                background: 'linear-gradient(135deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.08) 100%)',
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
                padding: '2px 10px',
                borderRadius: '20px',
                fontSize: 'var(--fs-xs)',
                color: 'rgba(255,255,255,0.95)',
                border: '1px solid rgba(255,255,255,0.15)',
                fontWeight: '600'
              }}>
                👑 {user?.name || 'מנהל'}
              </span>
              {user?.username === 'adielklein' && (
                pushEnabled ? (
                  <span
                    onClick={disablePush}
                    title="התראות פעילות — לחץ לכיבוי"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: 'rgba(76,175,80,0.3)',
                      border: '1px solid rgba(76,175,80,0.5)',
                      borderRadius: '20px',
                      padding: '2px 8px',
                      fontSize: 'var(--fs-xs)',
                      fontWeight: '600',
                      color: 'rgba(255,255,255,0.95)',
                      cursor: 'pointer',
                      userSelect: 'none'
                    }}>
                    <span style={{
                      width: '7px', height: '7px',
                      borderRadius: '50%',
                      backgroundColor: '#4caf50',
                      boxShadow: '0 0 4px #4caf50',
                      flexShrink: 0
                    }} />
                    🔔 פעיל
                  </span>
                ) : (
                  <button onClick={enablePush} style={{
                    background: 'rgba(255,255,255,0.2)',
                    color: 'white',
                    border: '1px solid rgba(255,255,255,0.3)',
                    borderRadius: '20px',
                    padding: '4px 12px',
                    minHeight: '36px',
                    fontSize: 'var(--fs-xs)',
                    fontWeight: '600',
                    cursor: 'pointer',
                    WebkitAppearance: 'none'
                  }}>
                    🔔 הפעל התראות
                  </button>
                )
              )}
            </div>
          </div>
          <ColorSchemeToggle />
          {/* מעבר לחשבון השחקן המקושר (ובלי קישור - פותח את חלון הקישור) */}
          <SwitchAccountButton user={user} always style={{
            background: 'linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.08) 100%)', color: 'white',
            border: '1px solid rgba(255,255,255,0.2)', borderRadius: '10px', padding: '0 0.6rem', minHeight: '44px', minWidth: '44px',
            fontSize: 'var(--fs-md)', fontWeight: 700, cursor: 'pointer', flexShrink: 0, fontFamily: 'inherit', whiteSpace: 'nowrap'
          }} />
          <button
            onClick={onLogout}
            style={{
              background: 'linear-gradient(135deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0.08) 100%)',
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)',
              color: 'white',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '10px',
              padding: '0 0.9rem',
              minHeight: '44px',
              fontSize: 'var(--fs-sm)',
              fontWeight: '600',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              WebkitAppearance: 'none',
              touchAction: 'manipulation',
              flexShrink: 0
            }}
          >
            יציאה
          </button>
        </div>
      </div>
    </div>
  );
}

export default AdminHeader;
