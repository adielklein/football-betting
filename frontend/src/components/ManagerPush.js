import React, { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { card } from './admin/adminUi';

// משותף למנהל הראשי (פאנל ההתראות) ולמנהל ליגה (מסך הניהול):
// SentPushList - הודעות שנשלחו, לכמה הגיעו ומי לחץ (בשרת: services/pushTracking)
// ManagerAlertSettings - "מי עוד לא הימר" לפני נעילה (בשרת: services/managerAlert)

const KIND_ICON = { broadcast: '📢', selective: '🎯', nudge: '📣', week: '🏆', pay: '💳' };

const when = (d) => {
  const t = new Date(d);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  const time = t.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  if (t.toDateString() === today.toDateString()) return `היום ${time}`;
  if (t.toDateString() === y.toDateString()) return `אתמול ${time}`;
  return `${t.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })} ${time}`;
};

const pill = (on) => ({
  fontSize: 'var(--fs-xs)', borderRadius: 999, padding: '2px 8px', fontWeight: 700,
  background: on ? 'var(--ok-bg, #dcfce7)' : 'var(--surface-3, #f3f4f6)', color: on ? 'var(--ok-fg, #166534)' : 'var(--text-3, #6b7280)'
});

export function SentPushList() {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API_URL}/notifications/sent`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('שגיאה בטעינה'))))
      .then((j) => setRows(Array.isArray(j) ? j : []))
      .catch((e) => { setError(e.message); setRows([]); });
  }, []);

  return (
    <div style={card}>
      <div style={{ fontWeight: 800, fontSize: 'var(--fs-md)', marginBottom: 2 }}>📬 הודעות שנשלחו</div>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', marginBottom: '0.5rem' }}>
        כמה לחצו על כל הודעה. לחיצה על הודעה מראה מי לחץ ומי לא.
      </div>
      {rows === null && <div style={{ textAlign: 'center', padding: '0.8rem', color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)' }}>טוען...</div>}
      {error && <div style={{ color: 'var(--bad-fg, #a81f17)', fontSize: 'var(--fs-sm)' }}>{error}</div>}
      {rows && rows.length === 0 && !error && (
        <div style={{ textAlign: 'center', padding: '1rem 0', color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)' }}>עוד לא נשלחו הודעות</div>
      )}
      {rows && rows.map((r) => {
        const pct = r.reached ? Math.round((r.clicked.length / r.reached) * 100) : 0;
        const isOpen = open === r._id;
        return (
          <div key={r._id} style={{ borderTop: '1px solid var(--border, #eef0f3)', padding: '9px 0' }}>
            <button type="button" onClick={() => setOpen(isOpen ? null : r._id)} aria-expanded={isOpen} style={{
              display: 'flex', gap: 10, alignItems: 'center', width: '100%', background: 'none', border: 'none', padding: 0,
              textAlign: 'inherit', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit'
            }}>
              <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--surface-3, #f0f2f5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem', flex: 'none' }}>{KIND_ICON[r.kind] || '🔔'}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: 'block', fontSize: 'var(--fs-sm)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</b>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>
                  {when(r.createdAt)} · נשלחה ל-{r.reached}{r.delivered != null && r.reached > 0 ? ` · 📲 אושרה במכשיר אצל ${r.delivered}` : ''}{r.allLeagues ? ' · כל הליגות' : ''}{r.sentByName ? ` · ${r.sentByName}` : ''}
                </span>
                <span style={{ display: 'block', height: 7, borderRadius: 99, background: 'var(--surface-3, #eef0f3)', overflow: 'hidden', marginTop: 5 }}>
                  <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: 'linear-gradient(90deg, #22c55e, #16a34a)' }} />
                </span>
              </span>
              <span style={{ fontWeight: 900, fontSize: 'var(--fs-md)', color: '#16a34a', minWidth: 44, textAlign: 'left' }}>{r.reached ? `${pct}%` : '-'}</span>
            </button>
            {isOpen && (
              <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {r.clicked.map((n, i) => <span key={`c${i}`} style={pill(true)}>✓ {n}</span>)}
                {r.notClicked.map((n, i) => <span key={`n${i}`} style={pill(false)}>{n}</span>)}
                {r.reached === 0 && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>ההודעה לא הגיעה לאף מכשיר</span>}
              </div>
            )}
          </div>
        );
      })}
      {rows && rows.length > 0 && (
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', marginTop: 6 }}>
          נספרת לחיצה על ההתראה. אי אפשר לדעת מי רק ראה אותה בלי ללחוץ.
        </div>
      )}
    </div>
  );
}

const me = () => { try { return JSON.parse(localStorage.getItem('football_betting_user') || '{}'); } catch (e) { return {}; } };

function Switch({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, width: '100%', padding: '9px 0',
      background: 'none', border: 'none', fontFamily: 'inherit', cursor: 'pointer', color: 'var(--text, #23272f)',
      fontSize: 'var(--fs-sm)', fontWeight: 700, textAlign: 'inherit'
    }}>
      <span>{label}</span>
      <span aria-hidden="true" style={{ width: 42, height: 24, borderRadius: 99, background: on ? '#22c55e' : '#d1d5db', position: 'relative', flex: 'none', transition: 'background .2s' }}>
        <span style={{ position: 'absolute', top: 3, insetInlineStart: on ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'inset-inline-start .2s' }} />
      </span>
    </button>
  );
}

export function ManagerAlertSettings() {
  const [s, setS] = useState(null);
  const uid = me().id || me()._id;

  useEffect(() => {
    if (!uid) return;
    fetch(`${API_URL}/notifications/settings/${uid}`).then((r) => (r.ok ? r.json() : null)).then((j) => j && setS(j)).catch(() => {});
  }, [uid]);

  const save = (patch) => {
    setS((prev) => ({ ...prev, ...patch }));
    fetch(`${API_URL}/notifications/settings`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: uid, ...patch })
    }).catch(() => {});
  };

  if (!s) return null;
  return (
    <div style={card}>
      <div style={{ fontWeight: 800, fontSize: 'var(--fs-md)', marginBottom: 2 }}>⚙️ התראות למנהל</div>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>
        לפני הנעילה תגיע התראה עם מי שעוד לא הימר, וכפתור ששולח להם תזכורת בלחיצה.
      </div>
      {!s.enabled && (
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #92400e)', background: 'var(--warn-bg, #fef3c7)', borderRadius: 10, padding: '6px 9px', marginTop: 6 }}>
          ההתראות כבויות אצלך, אז ההתראה לא תגיע. אפשר להפעיל בהגדרות ← התראות.
        </div>
      )}
      <Switch on={s.managerAlerts} onChange={(v) => save({ managerAlerts: v })} label="מי עוד לא הימר לפני נעילה" />
      {s.managerAlerts && (
        <div role="radiogroup" aria-label="כמה זמן לפני" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 6 }}>
          {[1, 2, 3].map((h) => {
            const on = Number(s.managerAlertHours) === h;
            return (
              <button key={h} type="button" role="radio" aria-checked={on} onClick={() => save({ managerAlertHours: h })} style={{
                padding: '7px 2px', borderRadius: 10, fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit',
                border: on ? '1.5px solid var(--theme-primary, #a50044)' : '1.5px solid transparent',
                background: on ? 'var(--surface-2, #fdf2f8)' : 'var(--surface-3, #f0f2f5)', color: on ? 'var(--theme-primary-text, #a50044)' : 'var(--text-2, #374151)'
              }}>{h === 1 ? 'שעה לפני' : h === 2 ? 'שעתיים לפני' : '3 שעות לפני'}</button>
            );
          })}
        </div>
      )}
      <div style={{ borderTop: '1px solid var(--border, #eef0f3)' }}>
        <Switch on={s.managerAllBetAlert} onChange={(v) => save({ managerAllBetAlert: v })} label="כל השחקנים הימרו 🎉" />
      </div>
    </div>
  );
}
