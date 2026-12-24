import React, { useCallback, useEffect, useState } from 'react';
import GoliSprite from '../GoliSprite';
import { SkeletonRows } from '../Skeleton';
import { toast } from '../../services/toast';
import { API_URL } from '../../config';

// 🐞 תקלות אצל משתמשים (backend/services/clientErrors.js): מסך שקרס, שגיאה
// באפליקציה, בקשה לשרת שנכשלה, הרשמה להתראות שנכשלה. תקלות זהות מקובצות,
// עם כמה פעמים, אצל מי, באילו מכשירים ובאיזו גרסה. "טופל" מעביר לרשימת
// הטופלו; אם התקלה חוזרת היא נפתחת שוב (ומגיע פוש).

const KIND = {
  crash: { icon: '💥', label: 'מסך קרס' },
  error: { icon: '⚠️', label: 'שגיאה' },
  api: { icon: '🌐', label: 'שרת' },
  push: { icon: '🔕', label: 'התראות' }
};

const span = (at) => {
  const min = Math.round((Date.now() - new Date(at)) / 60000);
  if (min < 1) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  if (h < 24) return `לפני ${h} שע׳`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
};

const card = { background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.05)' };
const muted = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' };
const tag = { fontSize: 'var(--fs-xs)', background: 'var(--surface-2, #eef1f4)', borderRadius: 8, padding: '2px 7px', color: 'var(--text-2, #4b5563)', whiteSpace: 'nowrap' };
const btn = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', borderRadius: 10, padding: '0.35rem 0.7rem', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit' };

function Item({ e, onResolve }) {
  const [open, setOpen] = useState(false);
  const k = KIND[e.kind] || KIND.error;
  const hot = e.count >= 5 || e.userCount >= 3;
  const names = (e.users || []).map((u) => u.name);
  return (
    <div style={{ padding: '0.7rem 0', borderTop: '1px solid var(--border, #eef0f3)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{
          fontWeight: 900, fontSize: 'var(--fs-xs)', borderRadius: 20, padding: '1px 8px', flex: 'none',
          background: hot ? 'var(--bad-bg, #fdecec)' : 'var(--warn-bg, #fff4d6)', color: hot ? 'var(--bad-fg, #b3261e)' : 'var(--warn-fg, #7c5306)'
        }}>{e.count}×</span>
        <b style={{ fontSize: 'var(--fs-sm)', flex: 1, minWidth: 0 }}>{k.icon} {e.title}</b>
        <span style={{ ...muted, flex: 'none' }}>{span(e.lastAt)}</span>
      </div>
      {e.reopenedAt && !e.resolvedAt && <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--bad-fg, #b3261e)', marginTop: 3 }}>↩️ חזרה אחרי שסומנה כמטופלת</div>}
      <div dir="auto" style={{ textAlign: 'start', fontFamily: 'ui-monospace, monospace', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: 4, overflowWrap: 'anywhere' }}>{e.message}</div>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>
        <span style={tag}>👥 {e.userCount <= 3 && names.length ? names.join(', ') : `${e.userCount} משתמשים`}</span>
        {(e.devices || []).slice(0, 2).map((d) => <span key={d.label} style={tag}>📱 {d.label}</span>)}
        {e.versions?.[0] && <span style={tag}>גרסה {e.versions[0].slice(0, 7)}</span>}
      </div>
      {open && (
        <div style={{ marginTop: 8, padding: '0.6rem', borderRadius: 10, background: 'var(--surface-2, #f6f8fa)', fontSize: 'var(--fs-xs)' }}>
          <div><b>מסך:</b> {e.screen || '-'} {e.url && <span dir="ltr" style={{ color: 'var(--text-3)' }}>{e.url.slice(0, 80)}</span>}</div>
          <div><b>פעם ראשונה:</b> {new Date(e.firstAt).toLocaleString('he-IL')}</div>
          {names.length > 0 && <div><b>אצל:</b> {names.join(', ')}{e.userCount > names.length ? ` ועוד ${e.userCount - names.length}` : ''}</div>}
          {(e.devices || []).length > 0 && <div><b>מכשירים:</b> {e.devices.map((d) => `${d.label} (${d.count})`).join(' · ')}</div>}
          {e.stack && <pre dir="ltr" style={{ textAlign: 'left', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '6px 0 0', fontSize: '0.68rem', color: 'var(--text-3)' }}>{e.stack}</pre>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <button type="button" style={btn} onClick={() => setOpen((v) => !v)}>{open ? 'פחות' : 'פרטים'}</button>
        <button type="button" style={btn} onClick={() => onResolve(e, !e.resolvedAt)}>{e.resolvedAt ? '↩️ פתיחה מחדש' : '✓ טופל'}</button>
      </div>
    </div>
  );
}

export default function ClientErrors({ onCount }) {
  const [status, setStatus] = useState('open');
  const [data, setData] = useState(null);
  const load = useCallback(() => fetch(`${API_URL}/logs/client-errors?status=${status}`)
    .then((r) => (r.ok ? r.json() : { open: 0, items: [] })).catch(() => ({ open: 0, items: [] }))
    .then((d) => { setData(d); if (onCount) onCount(d.open); }), [status, onCount]);
  useEffect(() => { setData(null); load(); }, [load]);

  const resolve = async (e, resolved) => {
    try {
      const r = await fetch(`${API_URL}/logs/client-errors/${e._id}/resolve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resolved }) });
      if (!r.ok) throw new Error();
      toast.success(resolved ? 'סומן כמטופל' : 'נפתח מחדש');
      load();
    } catch (err) { toast.error('הפעולה נכשלה'); }
  };

  const seg = (k, label) => (
    <button key={k} type="button" role="tab" aria-selected={status === k} onClick={() => setStatus(k)} style={{
      flex: 1, padding: '0.45rem', border: 'none', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--fs-sm)',
      fontWeight: status === k ? 800 : 600, background: status === k ? 'var(--surface, #fff)' : 'transparent',
      color: status === k ? 'var(--theme-primary-text, #007bff)' : 'var(--text-3, #5f6670)', boxShadow: status === k ? '0 2px 8px rgba(0,0,0,0.1)' : 'none'
    }}>{label}</button>
  );

  return (
    <div>
      <div role="tablist" style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--surface-3, #f0f2f5)', marginBottom: '0.7rem' }}>
        {seg('open', `פתוחות${data ? ` (${data.open})` : ''}`)}
        {seg('resolved', 'טופלו')}
        {seg('all', 'הכל')}
      </div>
      {!data ? <SkeletonRows rows={4} label="טוען תקלות..." /> : data.items.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', padding: '1.5rem 1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}><GoliSprite mood={status === 'open' ? 'celebrate' : 'idle'} size={80} talk={false} /></div>
          <b style={{ display: 'block', marginTop: 6 }}>{status === 'open' ? 'אין תקלות פתוחות 🎉' : 'אין כאן כלום'}</b>
          <div style={muted}>{status === 'open' ? 'כשמשהו יישבר אצל מישהו, הוא יופיע כאן ותקבל פוש' : ''}</div>
        </div>
      ) : (
        <div style={{ ...card, paddingTop: '0.2rem' }}>
          {data.items.map((e) => <Item key={e._id} e={e} onResolve={resolve} />)}
        </div>
      )}
      <div style={{ ...muted, textAlign: 'center' }}>תקלה שחוזרת אחרי "טופל" נפתחת שוב. נמחקות לבד אחרי 60 יום בלי הופעה</div>
    </div>
  );
}
