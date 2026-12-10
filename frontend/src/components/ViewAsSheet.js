import React, { useEffect, useState } from 'react';
import { Sheet, primaryBtn } from './player/LeagueSheets';
import { fetchViewLeagues, startViewAs } from '../services/viewAs';

// בחירת ליגה לצפייה כמשתמש (מנהל ליגה רואה בה גם את מסך הניהול)
export function ViewAsSheet({ target, onClose }) {
  const [leagues, setLeagues] = useState(null);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchViewLeagues(target._id).then((l) => {
      setLeagues(l);
      // מנהל ליגה: ברירת המחדל היא הליגה שהוא מנהל
      const first = l.find((x) => x.role === 'manager') || l[0];
      setPick(first ? String(first._id) : null);
    }).catch(() => setLeagues([]));
  }, [target._id]);

  const go = async () => {
    setBusy(true); setError('');
    try { await startViewAs(target._id, pick); } catch (e) { setError(e.message); setBusy(false); }
  };

  const opt = (sel) => ({
    display: 'flex', gap: 10, alignItems: 'center', width: '100%', textAlign: 'right', cursor: 'pointer', fontFamily: 'inherit',
    border: `1.5px solid ${sel ? 'var(--theme-primary, #a50044)' : 'var(--border, #e5e7eb)'}`,
    background: sel ? 'var(--theme-primary-soft, #fff5f8)' : 'var(--surface, #fff)', color: 'var(--text, #23272f)',
    borderRadius: 14, padding: '0.7rem', marginTop: 8
  });

  return (
    <Sheet title={`👁 לצפות כ-${target.name}`} sub="תראה בדיוק מה רואים אצלו. אי אפשר לשנות כלום בשמו, והצפייה נגמרת לבד אחרי שעה." onClose={onClose} labelId="view-as-sheet">
      {leagues === null && <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-3, #6b7280)' }}>טוען...</div>}
      {leagues && leagues.length === 0 && <div style={{ padding: '0.6rem 0', color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)' }}>המשתמש לא חבר באף ליגה.</div>}
      {leagues && leagues.length > 1 && leagues.map((l) => {
        const sel = pick === String(l._id);
        return (
          <button key={l._id} type="button" aria-pressed={sel} onClick={() => setPick(String(l._id))} style={opt(sel)}>
            <span style={{ fontSize: 22 }}>{l.emoji || (l.isMain ? '🏆' : '⚽')}</span>
            <span><b style={{ display: 'block' }}>{l.name}</b>
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>{l.role === 'manager' ? 'מנהל · כולל מסך הניהול' : 'שחקן'}</span></span>
          </button>
        );
      })}
      {leagues && leagues.length === 1 && (
        <div style={{ marginTop: 8, fontSize: 'var(--fs-sm)', color: 'var(--text-2, #4b5563)' }}>
          {leagues[0].emoji || '🏆'} {leagues[0].name} · {leagues[0].role === 'manager' ? 'מנהל, כולל מסך הניהול' : 'שחקן'}
        </div>
      )}
      {error && <div style={{ color: 'var(--bad-fg, #a81f17)', marginTop: 8, fontSize: 'var(--fs-sm)' }}>{error}</div>}
      <button type="button" disabled={busy || leagues === null} onClick={go} style={{ ...primaryBtn, opacity: busy ? 0.6 : 1 }}>
        {busy ? 'נכנס...' : 'להתחיל לצפות'}
      </button>
    </Sheet>
  );
}
