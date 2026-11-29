import React, { useEffect, useState } from 'react';
import { API_URL } from '../../config';

// כמה המסד והשרת תופסים מול התקרות של המסלול החינמי (בשרת:
// services/dbUsage.js). כדי לדעת מספרים אמיתיים לפני שהמערכת גדלה
const mb = (b) => (b == null ? '—' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))}KB` : `${(b / 1024 / 1024).toFixed(1)}MB`);
const NAMES = {
  bets: 'הימורים', matches: 'משחקים', users: 'משתמשים', weeks: 'שבועות', scores: 'ניקוד', apicaches: 'נתוני 365 שמורים',
  activitylogs: 'יומן פעילות', auditlogs: 'יומן פעולות', leagues: 'ליגות', monthexclusions: 'משתתפים חודשיים',
  inappnotifications: 'הודעות באפליקציה', privateleagues: 'ליגות פרטיות', memberships: 'חברויות בליגות',
  leagueimages: 'תמונות ליגות', migrations: 'הסבות'
};
const awake = (s) => (s < 3600 ? `${Math.round(s / 60)} דק'` : `${Math.round(s / 3600)} שע'`);

const bar = (pct) => {
  const color = pct >= 80 ? '#dc2626' : pct >= 60 ? '#f59e0b' : '#16a34a';
  return (
    <div style={{ height: 10, borderRadius: 6, background: 'var(--surface-3, #eef0f3)', overflow: 'hidden', margin: '6px 0 4px' }}>
      <div style={{ width: `${Math.max(1.5, Math.min(100, pct))}%`, height: '100%', background: color, borderRadius: 6 }} />
    </div>
  );
};

export default function UsageMeter() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/admin/usage`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message || 'שגיאה'); return j; })
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  const card = { background: 'var(--surface, #fff)', borderRadius: 14, padding: '0.85rem', marginBottom: '0.75rem', border: '1px solid var(--border, rgba(0,0,0,0.06))' };
  if (error) return <div style={card}><strong>📦 שימוש</strong><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--bad-fg, #b3261e)', marginTop: 4 }}>{error}</div></div>;
  if (!data) return <div style={card}><strong>📦 שימוש</strong><div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #888)', marginTop: 4 }}>טוען...</div></div>;

  const { db, server, leagues: lg } = data;
  const memPct = Math.round((server.rssBytes / server.memoryLimitBytes) * 100);
  return (
    <div style={card}>
      <strong style={{ fontSize: 'var(--fs-md)' }}>📦 שימוש מול המסלול החינמי</strong>

      <div style={{ marginTop: 10, fontSize: 'var(--fs-sm)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>מסד נתונים</span><b dir="ltr">{mb(db.usedBytes)} / {mb(db.limitBytes)} · {db.percent}%</b></div>
        {bar(db.percent)}
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>{db.objects.toLocaleString('he-IL')} רשומות · נתונים {mb(db.dataBytes)} · אינדקסים {mb(db.indexBytes)}</div>
      </div>

      <div style={{ marginTop: 12, fontSize: 'var(--fs-sm)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>זיכרון השרת</span><b dir="ltr">{mb(server.rssBytes)} / {mb(server.memoryLimitBytes)} · {memPct}%</b></div>
        {bar(memPct)}
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>ער ברצף כבר {awake(server.uptimeSeconds)}</div>
      </div>

      {lg && (
        <div style={{ marginTop: 12, fontSize: 'var(--fs-xs)', color: 'var(--text-2, #4b5563)', background: 'var(--surface-2, #f8f9fc)', borderRadius: 10, padding: '6px 8px' }}>
          🏟️ ליגות פרטיות: {lg.leagues} · חברים {lg.memberships} מתוך {lg.players} שחקנים
          {lg.weeksWithout || lg.exclusionsWithout
            ? <b style={{ color: 'var(--bad-fg, #b3261e)' }}> · בלי ליגה: {lg.weeksWithout} שבועות, {lg.exclusionsWithout} החרגות</b>
            : <span> · הכל משויך ✓</span>}
          {!lg.migratedAt && <b style={{ color: 'var(--bad-fg, #b3261e)' }}> · ההסבה עוד לא רצה</b>}
        </div>
      )}

      <button type="button" onClick={() => setOpen((v) => !v)} style={{ marginTop: 10, border: 'none', background: 'none', color: 'var(--theme-primary-text, #2563eb)', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
        {open ? '▲ להסתיר פירוט' : '▼ מה תופס הכי הרבה'}
      </button>
      {open && (
        <div style={{ marginTop: 6 }}>
          {db.collections.map((c) => (
            <div key={c.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 'var(--fs-xs)', padding: '4px 0', borderTop: '1px solid var(--border, #eceef1)' }}>
              <span>{NAMES[c.name] || c.name}</span>
              <span dir="ltr" style={{ color: 'var(--text-2, #4b5563)' }}>{c.count != null ? `${c.count.toLocaleString('he-IL')} · ` : ''}{mb((c.dataBytes || 0) + (c.indexBytes || 0) || null)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
