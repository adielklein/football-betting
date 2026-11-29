import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { getLeague, setLeague } from '../../services/leagueStore';
import { LeagueBadge, Sheet, primaryBtn } from '../player/LeagueSheets';

// "עובדים על" - הליגה הפרטית של פאנל הניהול, תמיד בראש המסך. כל המסכים
// (היום, שבוע, שחקנים, משתתפים חודשיים, התראות, פעילות, סטטיסטיקה) עובדים
// עליה. "כל הליגות יחד" = כמו לפני הליגות הפרטיות.
export const ADMIN_LEAGUE_EVENT = 'admin-league-changed';

export default function AdminLeagueBar({ onManage }) {
  const [leagues, setLeagues] = useState([]);
  const [current, setCurrent] = useState(getLeague());
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    fetch(`${API_URL}/private-leagues`).then((r) => (r.ok ? r.json() : [])).then((l) => setLeagues(Array.isArray(l) ? l : [])).catch(() => {});
  }, []);
  useEffect(() => {
    load();
    window.addEventListener('private-leagues-changed', load);
    return () => window.removeEventListener('private-leagues-changed', load);
  }, [load]);

  const visible = leagues.filter((l) => !l.deletedAt);
  const sel = visible.find((l) => String(l._id) === String(current)) || null;
  const choose = (id) => {
    setLeague(id || null);
    setCurrent(id || null);
    setOpen(false);
    window.dispatchEvent(new CustomEvent(ADMIN_LEAGUE_EVENT, { detail: id || null }));
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="בחירת ליגה" style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', marginBottom: '0.7rem', padding: '0.55rem 0.75rem',
        borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right', color: 'var(--text, #23272f)',
        background: 'var(--surface, #fff)', border: 'none', boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
        borderInlineStart: `6px solid ${sel ? sel.color : '#64748b'}`
      }}>
        {sel ? <LeagueBadge league={sel} size={38} /> : <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: '50%', background: '#64748b', display: 'grid', placeItems: 'center', fontSize: 20 }}>🌐</span>}
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', fontWeight: 600 }}>עובדים על</span>
          <b style={{ display: 'block', fontSize: 'var(--fs-md)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sel ? sel.name : 'כל הליגות יחד'}</b>
        </span>
        <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--theme-primary-text, #a50044)', whiteSpace: 'nowrap' }}>החלפה ▾</span>
      </button>

      {open && (
        <Sheet title="🏟️ על איזו ליגה עובדים?" sub="כל המסכים בפאנל יציגו רק את הליגה שתבחר" onClose={() => setOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: '0.8rem' }}>
            {visible.map((lg) => {
              const on = sel && String(sel._id) === String(lg._id);
              const week = lg.lastWeek ? (lg.lastWeek.active ? `🟢 ${lg.lastWeek.name}` : lg.lastWeek.name) : 'עוד אין שבועות';
              return (
                <button key={lg._id} type="button" onClick={() => choose(lg._id)} aria-current={on ? 'true' : undefined} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '0.6rem 0.7rem', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right',
                  color: 'var(--text, #23272f)', background: on ? 'var(--surface-2, #f8f9fc)' : 'var(--surface, #fff)',
                  border: on ? `2px solid ${lg.color}` : '1.5px solid var(--border, #e5e7eb)', opacity: lg.active ? 1 : 0.6
                }}>
                  <LeagueBadge league={lg} size={42} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: 'block', fontSize: 'var(--fs-md)' }}>{lg.name}{!lg.active && ' · מושהית'}</b>
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>
                      {lg.members} חברים · {lg.managers?.length ? `🛠 ${lg.managers.map((m) => m.name).join(', ')}` : lg.isMain ? 'בניהול שלך' : 'בלי מנהל'} · {week}
                    </span>
                  </span>
                  {on && <span aria-hidden="true" style={{ fontWeight: 900, color: lg.color }}>✓</span>}
                </button>
              );
            })}
            <button type="button" onClick={() => choose(null)} aria-current={!sel ? 'true' : undefined} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '0.6rem 0.7rem', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right',
              color: 'var(--text, #23272f)', background: !sel ? 'var(--surface-2, #f8f9fc)' : 'var(--surface, #fff)', border: !sel ? '2px solid #64748b' : '1.5px solid var(--border, #e5e7eb)'
            }}>
              <span aria-hidden="true" style={{ width: 42, height: 42, borderRadius: '50%', background: '#64748b', display: 'grid', placeItems: 'center', fontSize: 22 }}>🌐</span>
              <span style={{ flex: 1 }}>
                <b style={{ display: 'block', fontSize: 'var(--fs-md)' }}>כל הליגות יחד</b>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>מבט כללי על כל המערכת</span>
              </span>
            </button>
          </div>
          <button type="button" style={primaryBtn} onClick={() => { setOpen(false); onManage && onManage(); }}>⚙️ ניהול הליגות: פתיחה, מנהלים, הזמנות</button>
        </Sheet>
      )}
    </>
  );
}
