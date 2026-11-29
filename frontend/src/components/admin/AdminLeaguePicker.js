import React, { useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { getLeague, setLeague } from '../../services/leagueStore';
import { LeagueBadge } from '../player/LeagueSheets';

// בורר הליגה הפרטית של פאנל הניהול: כל המסכים (היום, שבוע, שחקנים,
// משתתפים חודשיים, פעילות...) עובדים על הליגה שנבחרה. "כל הליגות" - כמו
// לפני הליגות הפרטיות. מוצג רק כשיש יותר מליגה אחת
export default function AdminLeaguePicker() {
  const [leagues, setLeagues] = useState([]);
  const current = getLeague();
  useEffect(() => {
    fetch(`${API_URL}/private-leagues`).then((r) => (r.ok ? r.json() : [])).then((l) => setLeagues(Array.isArray(l) ? l : [])).catch(() => {});
  }, []);
  if (leagues.length < 2) return null;
  const sel = leagues.find((l) => String(l._id) === String(current));
  const change = (id) => { setLeague(id || null); window.location.reload(); };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.6rem', background: 'var(--surface, #fff)', borderRadius: 14, padding: '0.45rem 0.6rem', border: '1px solid var(--border, rgba(0,0,0,0.06))' }}>
      {sel ? <LeagueBadge league={sel} size={28} /> : <span aria-hidden="true" style={{ fontSize: 22 }}>🌐</span>}
      <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-sm)', fontWeight: 700 }}>
        ליגה:
        <select value={sel ? sel._id : ''} onChange={(e) => change(e.target.value)} style={{ flex: 1, padding: '0.4rem 0.5rem', borderRadius: 10, border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', fontFamily: 'inherit', fontSize: 'var(--fs-sm)' }}>
          <option value="">🌐 כל הליגות</option>
          {leagues.map((l) => <option key={l._id} value={l._id}>{l.emoji} {l.name}{l.deletedAt ? ' (נמחקה)' : l.active ? '' : ' (מושהית)'}</option>)}
        </select>
      </label>
    </div>
  );
}
