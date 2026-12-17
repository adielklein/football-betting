import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../../config';

// יומן פעילות שחקנים (בשרת: services/activityLog.js) - מה כל שחקן עשה ומתי:
// פתיחות, התחברויות (גם כושלות), הימורים ושינויים, ניסיונות שנחסמו,
// תגובות, צפיות (סיפור, סיכום, נתוני משחק, יומן) ושינויי הגדרות. נשמר 90 יום.
const KINDS = [
  { key: '', label: 'הכל' },
  { key: 'bet_new,bet_change,bets_import', label: 'הימורים' },
  { key: 'bet_blocked', label: 'נחסמו' },
  { key: 'reaction_add,reaction_remove', label: 'תגובות' },
  { key: 'app_open,login,register,league_join', label: 'כניסות' },
  { key: 'story_view,wrapped_view,stats_view,calendar_add', label: 'צפיות' },
  { key: 'theme_change,profile_change,password_change,push_on,push_off,push_settings', label: 'הגדרות' },
  { key: 'login_failed', label: 'כניסות שנכשלו' }
];
const ICON = {
  app_open: '📱', login: '🔑', bet_new: '🎯', bet_change: '✏️', bet_blocked: '🔒', boost: '🚀',
  reaction_add: '💬', reaction_remove: '↩️', story_view: '📖', wrapped_view: '🎁',
  stats_view: '📊', calendar_add: '📅', theme_change: '🎨', profile_change: '👤', password_change: '🔐',
  push_on: '🔔', push_off: '🔕', push_settings: '⚙️', login_failed: '⛔',
  league_join: '🏟️', register: '🆕', bets_import: '📥'
};
const LABEL = {
  app_open: 'פתיחת האפליקציה', login: 'התחברות', bet_new: 'הימור חדש', bet_change: 'שינוי הימור', bet_blocked: 'ניסיון להמר אחרי הסגירה', boost: 'בחירת משחק בוסט',
  reaction_add: 'תגובה', reaction_remove: 'ביטול תגובה', story_view: 'צפייה בסיפור השבוע', wrapped_view: 'צפייה בסיכום',
  stats_view: 'נתוני משחק', calendar_add: 'הוספה ליומן', theme_change: 'החלפת קבוצה', profile_change: 'שינוי פרופיל',
  password_change: 'שינוי סיסמה', push_on: 'הפעלת התראות', push_off: 'כיבוי התראות', push_settings: 'הגדרות התראות',
  login_failed: 'ניסיון כניסה עם סיסמה שגויה', league_join: 'הצטרפות לליגה', register: 'הרשמה בהזמנה', bets_import: 'ייבוא הימורים'
};

const when = (d) => {
  const t = new Date(d);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  const time = t.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  if (t.toDateString() === today.toDateString()) return `היום ${time}`;
  if (t.toDateString() === y.toDateString()) return `אתמול ${time}`;
  return `${t.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })} ${time}`;
};
const ago = (d) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 2) return 'עכשיו';
  if (m < 60) return `לפני ${m} דק'`;
  const h = Math.round(m / 60);
  if (h < 24) return `לפני ${h} שע'`;
  const days = Math.round(h / 24);
  return days === 1 ? 'אתמול' : `לפני ${days} ימים`;
};

const chip = (on) => ({
  border: 'none', borderRadius: 999, padding: '5px 11px', fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
  background: on ? 'var(--theme-tile, #2f6fd0)' : 'var(--surface-3, #eef0f3)', color: on ? 'var(--theme-tile-fg, #fff)' : 'var(--text-2, #3d434c)'
});

export default function ActivityLog() {
  const [players, setPlayers] = useState([]);
  const [userId, setUserId] = useState('');
  const [kind, setKind] = useState('');
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API_URL}/activity/last-seen`).then((r) => (r.ok ? r.json() : [])).then((rows) => setPlayers(Array.isArray(rows) ? rows : [])).catch(() => {});
  }, []);

  const load = useCallback(async (before) => {
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams();
      if (userId) q.set('userId', userId);
      if (kind) q.set('action', kind);
      if (before) q.set('before', before);
      const r = await fetch(`${API_URL}/activity?${q}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'שגיאה בטעינה');
      setItems((prev) => (before ? [...prev, ...j.items] : j.items));
      setMore(!!j.more);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [userId, kind]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="card" style={{ padding: '0.8rem' }}>
      <div style={{ fontWeight: 800, fontSize: 'var(--fs-md)', marginBottom: 2 }}>🗂️ פעילות שחקנים</div>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', marginBottom: '0.6rem' }}>מה כל שחקן עשה ומתי. נשמר 90 יום.</div>

      {/* מתי כל אחד היה פעיל לאחרונה - לחיצה מסננת אליו */}
      {players.length > 0 && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 6 }}>
          <button type="button" style={chip(!userId)} onClick={() => setUserId('')}>כולם</button>
          {players.map((p) => (
            <button key={p.userId} type="button" style={chip(userId === p.userId)} onClick={() => setUserId(userId === p.userId ? '' : p.userId)}>
              {p.name} · <span style={{ fontWeight: 500 }}>{ago(p.at)}</span>
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 8 }}>
        {KINDS.map((k) => <button key={k.key || 'all'} type="button" style={chip(kind === k.key)} onClick={() => setKind(k.key)}>{k.label}</button>)}
      </div>

      {error && <div style={{ color: 'var(--bad-fg, #a81f17)', fontSize: 'var(--fs-sm)' }}>{error}</div>}
      {!loading && !error && items.length === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--text-3, #6b7280)', padding: '1.2rem 0', fontSize: 'var(--fs-sm)' }}>אין עדיין פעילות להצגה</div>
      )}

      <div>
        {items.map((it) => (
          <div key={it._id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '7px 0', borderTop: '1px solid var(--border, #eceef1)' }}>
            <span aria-hidden="true" style={{ fontSize: '1.05rem', lineHeight: 1.3 }}>{ICON[it.action] || '•'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 700 }}>
                {it.userName} <span style={{ fontWeight: 500, color: 'var(--text-2, #4b5563)' }}>· {LABEL[it.action] || it.action}</span>
              </div>
              {it.details && !['app_open', 'login', 'password_change', 'login_failed'].includes(it.action) && (
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2, #4b5563)', overflowWrap: 'anywhere' }}><bdi>{it.details}</bdi></div>
              )}
            </div>
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', whiteSpace: 'nowrap' }}>{when(it.updatedAt || it.createdAt)}</span>
          </div>
        ))}
      </div>
      {loading && <div style={{ textAlign: 'center', padding: '0.8rem', color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)' }}>טוען...</div>}
      {more && !loading && (
        <button type="button" className="btn" onClick={() => load(items[items.length - 1].createdAt)} style={{ width: '100%', marginTop: 8 }}>עוד</button>
      )}
    </div>
  );
}
