import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../config';
import { Sheet, primaryBtn, inputStyle } from './player/LeagueSheets';

// חשבונות מקושרים: אותו אדם עם חשבון אדמין וחשבון שחקן (או כמה). מקשרים
// פעם אחת עם הסיסמה של החשבון השני, ומאז עוברים ביניהם בלחיצה - מכל מכשיר.

const cacheKey = (uid) => `linked_accounts:${uid}`;
const readCache = (uid) => {
  try { const v = JSON.parse(localStorage.getItem(cacheKey(uid)) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
};
const writeCache = (uid, list) => { try { localStorage.setItem(cacheKey(uid), JSON.stringify(list)); } catch (e) { /* כלום */ } };

const roleLabel = (a) => (a.role === 'admin' ? '🛠 אדמין' : '👤 שחקן');

export function useLinkedAccounts(user) {
  const uid = user?._id || user?.id;
  const [list, setList] = useState(() => (uid ? readCache(uid) : []));
  const save = useCallback((l) => { const arr = Array.isArray(l) ? l : []; setList(arr); if (uid) writeCache(uid, arr); }, [uid]);
  const reload = useCallback(() => {
    if (!uid) return;
    fetch(`${API_URL}/auth/linked`).then((r) => (r.ok ? r.json() : null)).then((l) => { if (l) save(l); }).catch(() => {});
  }, [uid, save]);
  useEffect(() => { reload(); }, [reload]);
  return { list, save, reload };
}

// מעבר: השרת מחזיר כניסה מלאה לחשבון השני. מנקים את מה ששייך לחשבון הנוכחי
// וטוענים מחדש - כמו התחברות רגילה, בלי להקליד סיסמה
export async function switchAccount(id) {
  const r = await fetch(`${API_URL}/auth/switch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.user) throw new Error(j.message || 'המעבר נכשל');
  // App מחליף את המשתמש במקום (בלי רענון הדף - הרבה יותר מהיר)
  window.dispatchEvent(new CustomEvent('account-switch', { detail: j.user }));
}

// מסך האדמין נטען בנפרד; טוענים אותו מראש כשיש לאן לעבור, כדי שהמעבר יהיה מיידי
const preloadAdmin = () => { import('./admin/AdminView').catch(() => {}); };

const rowBtn = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', borderRadius: 10, padding: '0.4rem 0.7rem', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit' };

export function LinkedAccountsSheet({ user, linked, onClose }) {
  const { list, save } = linked;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(!list.length);
  const isAdmin = user?.role === 'admin'; // אדמין מקשר בבחירה מרשימה, בלי סיסמה
  const [people, setPeople] = useState([]);
  useEffect(() => {
    if (!isAdmin || !showForm) return;
    fetch(`${API_URL}/auth/users`, { headers: { 'X-League': '' } }).then((r) => (r.ok ? r.json() : [])).then((u) => {
      const me = String(user?._id || user?.id);
      const taken = new Set(list.map((a) => String(a.id)));
      setPeople((Array.isArray(u) ? u : []).filter((x) => x.username && x.role !== 'bot' && String(x._id) !== me && !taken.has(String(x._id)))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'he')));
    }).catch(() => {});
  }, [isAdmin, showForm, list, user]);

  const link = async () => {
    setBusy('link'); setError('');
    try {
      const r = await fetch(`${API_URL}/auth/link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: username.trim(), password }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || 'הקישור נכשל');
      save(j); setUsername(''); setPassword(''); setShowForm(false);
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  const unlink = async (a) => {
    if (!window.confirm(`לבטל את הקישור לחשבון "${a.name}"?`)) return;
    setBusy(`un:${a.id}`); setError('');
    try {
      const r = await fetch(`${API_URL}/auth/link/${a.id}`, { method: 'DELETE' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || 'הביטול נכשל');
      save(j);
    } catch (e) { setError(e.message); }
    setBusy('');
  };
  const go = async (a) => {
    setBusy(`go:${a.id}`); setError('');
    try { await switchAccount(a.id); } catch (e) { setError(e.message); setBusy(''); }
  };

  return (
    <Sheet title="🔁 החשבונות שלי" sub="מעבר בלחיצה בין החשבונות המקושרים, בלי להקליד סיסמה" onClose={onClose} labelId="linked-accounts-title">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: '0.8rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.6rem 0.7rem', borderRadius: 14, border: '2px solid var(--theme-primary, #a50044)', background: 'var(--surface-2, #f8f9fc)' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: 'block' }}>{user?.name}</b>
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{roleLabel(user || {})} · מחובר עכשיו</span>
          </span>
          <span aria-hidden="true" style={{ fontWeight: 900, color: 'var(--theme-primary, #a50044)' }}>✓</span>
        </div>
        {list.map((a) => (
          <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.6rem 0.7rem', borderRadius: 14, border: '1.5px solid var(--border, #e5e7eb)' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: 'block' }}>{a.name}</b>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{roleLabel(a)} · <bdi>{a.username}</bdi></span>
            </span>
            <button type="button" style={{ ...rowBtn, color: 'var(--text-3, #5f6670)' }} disabled={!!busy} onClick={() => unlink(a)} aria-label={`ביטול הקישור ל${a.name}`}>✕</button>
            <button type="button" style={{ ...rowBtn, background: 'var(--theme-primary, #a50044)', color: '#fff', border: 'none' }} disabled={!!busy} onClick={() => go(a)}>
              {busy === `go:${a.id}` ? 'עובר...' : 'מעבר ←'}
            </button>
          </div>
        ))}
      </div>

      {isAdmin && !showForm && <button type="button" style={{ ...rowBtn, width: '100%', marginTop: '0.7rem', padding: '0.6rem' }} onClick={() => setShowForm(true)}>➕ לקשר עוד חשבון</button>}
      {isAdmin && showForm && (
        <div style={{ marginTop: '0.9rem' }}>
          <div style={{ fontWeight: 800, fontSize: 'var(--fs-sm)' }}>➕ קישור חשבון</div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', margin: '0.15rem 0 0.5rem' }}>{isAdmin ? 'בוחרים את החשבון השני שלך (למשל חשבון השחקן) - בלי סיסמה. שימו לב: מהחשבון הזה יהיה אפשר לעבור לאדמין' : 'שם המשתמש והסיסמה של החשבון השני - פעם אחת בלבד'}</div>
          {isAdmin ? (
            <select style={inputStyle} value={username} onChange={(e) => setUsername(e.target.value)} aria-label="החשבון לקישור">
              <option value="">בחירת חשבון...</option>
              {people.map((p) => <option key={p._id} value={p.username}>{p.name} · {p.username}{p.role === 'admin' ? ' (אדמין)' : ''}</option>)}
            </select>
          ) : (
            <>
              <input style={inputStyle} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="שם משתמש" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" aria-label="שם המשתמש של החשבון השני" />
              <input style={{ ...inputStyle, marginTop: 6 }} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="סיסמה" autoComplete="off" aria-label="הסיסמה של החשבון השני"
                onKeyDown={(e) => { if (e.key === 'Enter' && username.trim() && password) link(); }} />
            </>
          )}
          <button type="button" style={primaryBtn} disabled={!!busy || !username.trim() || (!isAdmin && !password)} onClick={link}>{busy === 'link' ? 'רגע...' : '🔗 לקשר'}</button>
        </div>
      )}
      {error && <div role="alert" style={{ marginTop: '0.6rem', padding: '0.5rem 0.7rem', borderRadius: 10, background: 'var(--bad-bg, #fee2e2)', color: 'var(--bad-fg, #991b1b)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>{error}</div>}
    </Sheet>
  );
}

// כפתור מעבר מהיר לכותרת. חשבון מקושר אחד - מעבר מיידי; כמה - חלון בחירה.
// always: מוצג גם בלי קישורים (באדמין - כדי שיהיה מאיפה לקשר)
export function SwitchAccountButton({ user, style, always = false }) {
  const linked = useLinkedAccounts(user);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { list } = linked;
  if (!list.length && !always) return null;
  const only = list.length === 1 ? list[0] : null;
  const label = only ? (only.role === 'admin' ? '🛠' : '👤') : '🔁';
  if (only && only.role === 'admin') preloadAdmin();
  const click = async () => {
    if (!only) { setOpen(true); return; }
    setBusy(true);
    try { await switchAccount(only.id); } catch (e) { setBusy(false); setOpen(true); }
  };
  return (
    <>
      <button type="button" onClick={click} onContextMenu={(e) => { e.preventDefault(); setOpen(true); }} disabled={busy}
        aria-label={only ? `מעבר לחשבון ${only.name} (${only.role === 'admin' ? 'אדמין' : 'שחקן'})` : 'החשבונות שלי'} style={style}>
        {busy ? <span aria-hidden="true" style={{ display: 'inline-block', animation: 'spin 0.8s linear infinite' }}>⏳</span> : label}
      </button>
      {open && <LinkedAccountsSheet user={user} linked={linked} onClose={() => setOpen(false)} />}
    </>
  );
}

// כרטיס בהגדרות החשבון: מי מקושר, ומשם מקשרים / עוברים
export function LinkedAccountsCard({ user }) {
  const linked = useLinkedAccounts(user);
  const [open, setOpen] = useState(false);
  const { list } = linked;
  return (
    <div style={{ paddingTop: '0.75rem', marginTop: '0.75rem', borderTop: '1px solid var(--border, #eef1f4)' }}>
      <div style={{ fontWeight: 700, marginBottom: '0.2rem' }}>🔁 חשבונות מקושרים</div>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', marginBottom: '0.45rem' }}>
        {list.length ? `מקושר ל: ${list.map((a) => `${a.name} (${a.role === 'admin' ? 'אדמין' : 'שחקן'})`).join(', ')}` : 'יש לך עוד חשבון (למשל אדמין)? מקשרים פעם אחת ועוברים בלחיצה'}
      </div>
      <button type="button" className="btn" style={{ width: '100%' }} onClick={() => setOpen(true)}>{list.length ? '🔁 מעבר / ניהול קישורים' : '🔗 לקשר חשבון'}</button>
      {open && <LinkedAccountsSheet user={user} linked={linked} onClose={() => setOpen(false)} />}
    </div>
  );
}
