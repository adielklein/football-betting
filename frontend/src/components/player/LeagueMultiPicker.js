import React, { useMemo, useState } from 'react';
import LeagueLogo from '../LeagueLogo';
import { groupLeagues } from '../../utils/leagueGroups';

// בחירת ליגות כדורגל לשבוע (אצל מנהל הליגה): מסודר כמו בפאנל הניהול -
// קבוצות (ליגות / גביעים / אירופאיות / נבחרות) שנפתחות בלחיצה, בתוך
// "ליגות" חלוקה לפי מדינה, חיפוש, ותגיות של מה שנבחר למעלה.
//
// single: בחירה של ליגה אחת (הוספת משחק באדמין) - בלי תגיות, עיגול במקום ריבוע
export default function LeagueMultiPicker({ leagues, value, onChange, single = false }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => groupLeagues(leagues), [leagues]);
  // נפתחת הקבוצה של מה שכבר נבחר, ואם אין - "ליגות"
  const [open, setOpen] = useState(() => (groups.find((g) => g.leagues.some((l) => value.has(l._id)))?.key) || 'league');
  const selected = leagues.filter((l) => value.has(l._id));
  const toggle = (id) => {
    if (single) { onChange(new Set([id])); return; }
    const n = new Set(value); if (n.has(id)) n.delete(id); else n.add(id); onChange(n);
  };
  const setMany = (ids, on) => { const n = new Set(value); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); onChange(n); };

  const row = (l) => {
    const on = value.has(l._id);
    return (
      <button key={l._id} type="button" role={single ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => toggle(l._id)} style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '0.55rem 0.6rem', border: 'none', borderRadius: 10,
        background: on ? 'var(--surface-2, #f3f4f6)' : 'transparent', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text, #23272f)', textAlign: 'right'
      }}>
        <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: single ? '50%' : 7, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 13, color: '#fff',
          border: '2px solid var(--theme-primary, #a50044)', background: on ? 'var(--theme-primary, #a50044)' : 'transparent' }}>{on ? '✓' : ''}</span>
        <LeagueLogo league={l} size={22} />
        <span style={{ flex: 1, fontSize: 'var(--fs-sm)', fontWeight: on ? 800 : 600 }}>{l.name}</span>
      </button>
    );
  };

  // בתוך קבוצה: לפי מדינה (כשיש יותר ממדינה אחת)
  const byRegion = (list) => {
    const m = new Map();
    for (const l of list) { const r = l.region || 'אחר'; if (!m.has(r)) m.set(r, []); m.get(r).push(l); }
    return [...m.entries()];
  };

  const term = q.trim();
  const found = term ? leagues.filter((l) => (l.name || '').includes(term) || (l.region || '').includes(term)) : null;

  return (
    <div>
      {!single && selected.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {selected.map((l) => (
            <button key={l._id} type="button" onClick={() => toggle(l._id)} aria-label={`להסיר את ${l.name}`} style={{
              display: 'inline-flex', alignItems: 'center', gap: 5, padding: '0.25rem 0.55rem', borderRadius: 999, border: 'none', cursor: 'pointer',
              background: 'var(--theme-primary, #a50044)', color: '#fff', fontWeight: 700, fontSize: 'var(--fs-xs)', fontFamily: 'inherit'
            }}>
              <LeagueLogo league={l} size={14} /> {l.name} <span aria-hidden="true">✕</span>
            </button>
          ))}
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 חיפוש ליגה או מדינה" aria-label="חיפוש ליגה" style={{
        width: '100%', boxSizing: 'border-box', padding: '0.55rem 0.75rem', borderRadius: 12, border: '1.5px solid var(--border, #e5e7eb)',
        background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', fontSize: 'var(--fs-sm)', fontFamily: 'inherit', marginBottom: 8
      }} />

      {found ? (
        <div style={{ border: '1.5px solid var(--border, #e5e7eb)', borderRadius: 12, padding: 4 }}>
          {found.length ? found.map(row) : <div style={{ padding: '0.6rem', fontSize: 'var(--fs-sm)', color: 'var(--text-3, #5f6670)' }}>לא נמצאה ליגה</div>}
        </div>
      ) : groups.map((g) => {
        const isOpen = open === g.key;
        const count = g.leagues.filter((l) => value.has(l._id)).length;
        const regions = byRegion(g.leagues);
        return (
          <div key={g.key} style={{ border: '1.5px solid var(--border, #e5e7eb)', borderRadius: 12, marginBottom: 6, overflow: 'hidden' }}>
            <button type="button" onClick={() => setOpen(isOpen ? null : g.key)} aria-expanded={isOpen} style={{
              display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '0.65rem 0.75rem', border: 'none', cursor: 'pointer',
              background: isOpen ? 'var(--surface-2, #f8f9fc)' : 'var(--surface, #fff)', fontFamily: 'inherit', color: 'var(--text, #23272f)', textAlign: 'right'
            }}>
              <span aria-hidden="true" style={{ fontSize: 18 }}>{g.icon}</span>
              <b style={{ flex: 1, fontSize: 'var(--fs-sm)' }}>{g.label}</b>
              {count > 0 && <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: '#fff', background: 'var(--theme-primary, #a50044)', borderRadius: 999, padding: '1px 8px' }}>{count}</span>}
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{g.leagues.length}</span>
              <span aria-hidden="true" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>▾</span>
            </button>
            {isOpen && (
              <div style={{ padding: '0 4px 6px' }}>
                {regions.map(([region, list]) => (
                  <div key={region}>
                    {regions.length > 1 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0.45rem 0.6rem 0.15rem' }}>
                        <span style={{ flex: 1, fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--text-3, #5f6670)' }}>{region}</span>
                        {!single && list.length > 1 && (
                          <button type="button" onClick={() => setMany(list.map((l) => l._id), !list.every((l) => value.has(l._id)))} style={{ border: 'none', background: 'none', color: 'var(--theme-primary-text, #a50044)', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit' }}>
                            {list.every((l) => value.has(l._id)) ? 'לבטל הכל' : 'לבחור הכל'}
                          </button>
                        )}
                      </div>
                    )}
                    {list.map(row)}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
