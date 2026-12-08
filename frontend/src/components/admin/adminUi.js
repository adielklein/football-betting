import React, { useMemo, useState } from 'react';
import GoliSprite from '../GoliSprite';
import { Sheet } from '../player/LeagueSheets';
import LeagueMultiPicker from '../player/LeagueMultiPicker';
import LeagueLogo from '../LeagueLogo';

// ערכת העיצוב של פאנל הניהול: אותו מראה כמו מסך הניהול של מנהל הליגה
// (ManageView) - כרטיסים לבנים, כפתור ראשי בצבעי הקבוצה, גולי עם טיפ,
// ובחירה מרשימה שנפתחת כחלון מלמטה במקום <select> של הדפדפן.

export const card = {
  background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem',
  boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.05)'
};

export const soft = {
  border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)',
  borderRadius: 12, padding: '0.55rem 0.8rem', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit'
};

export const gradient = 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))';

// כפתור הפעולה הראשית של הלשונית ("➕ שבוע חדש")
export function CtaButton({ children, onClick, disabled, tour, style }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-tour={tour} style={{
      display: 'block', width: '100%', margin: '0 0 0.7rem', padding: '0.8rem', borderRadius: 16, border: 'none',
      background: gradient, color: '#fff', fontWeight: 800, fontSize: 'var(--fs-md)', cursor: disabled ? 'default' : 'pointer',
      fontFamily: 'inherit', boxShadow: '0 4px 14px rgba(0,0,0,0.18)', opacity: disabled ? 0.6 : 1, ...style
    }}>{children}</button>
  );
}

// גולי מסביר מה עושים כאן
export function GoliTip({ mood = 'idle', children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.6rem' }}>
      <GoliSprite mood={mood} size={46} talk={false} />
      <div style={{
        background: 'var(--surface, #fff)', borderRadius: 14, padding: '0.5rem 0.75rem', fontSize: 'var(--fs-sm)', fontWeight: 700,
        boxShadow: '0 2px 10px rgba(0,0,0,0.08)', flex: 1
      }}>{children}</div>
    </div>
  );
}

// תווית של שדה בטופס
export function Field({ label, children, style }) {
  return (
    <label style={{ display: 'block', marginBottom: '0.6rem', ...style }}>
      <span style={{ display: 'block', fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--text-3, #5f6670)', margin: '0 2px 4px' }}>{label}</span>
      {children}
    </label>
  );
}

// בחירה בין 2-4 אפשרויות כמקטעים (במקום רשימה נפתחת)
// options: [{ value, label }]
export function Segmented({ value, onChange, options, ariaLabel }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--surface-3, #f0f2f5)' }}>
      {options.map((o) => {
        const on = String(o.value) === String(value);
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} style={{
            flex: 1, padding: '0.5rem 0.3rem', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
            fontSize: 'var(--fs-sm)', fontWeight: on ? 800 : 600,
            background: on ? 'var(--surface, #fff)' : 'transparent',
            color: on ? 'var(--theme-primary-text, #a50044)' : 'var(--text-3, #5f6670)',
            boxShadow: on ? '0 1px 4px rgba(0,0,0,0.12)' : 'none'
          }}>{o.label}</button>
        );
      })}
    </div>
  );
}

// החץ שבצד השדה: תג צבעוני, כדי שיהיה ברור שאפשר ללחוץ
export const Chevron = () => (
  <span aria-hidden="true" style={{
    marginInlineStart: 'auto', width: 24, height: 24, borderRadius: 8, flexShrink: 0, display: 'grid', placeItems: 'center',
    background: 'var(--info-bg, #eef2ff)', color: 'var(--info-fg, #1e40af)', fontSize: 11
  }}>▼</span>
);

export const triggerBox = {
  display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '0.6rem 0.75rem', borderRadius: 12,
  border: '1.5px solid var(--border, #dfe3e8)', background: 'var(--surface, #fff)', color: 'var(--text, #23272f)',
  fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right', boxSizing: 'border-box'
};

/**
 * בחירה מרשימה בחלון מלמטה - חיפוש, קבוצות ו-✓ על מה שנבחר.
 * options: [{ value, label, icon, sub, group }]
 * הכפתור הסגור נראה כמו שדה עם חץ. renderValue מחליף את מה שמוצג בו.
 */
export function SheetSelect({ value, onChange, options, title, sub, placeholder = 'בחירה…', searchable, ariaLabel, renderValue, style, disabled, z }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => String(o.value) === String(value));
  const showSearch = searchable ?? options.length > 8;

  const groups = useMemo(() => {
    const term = q.trim();
    const list = term ? options.filter((o) => String(o.label).includes(term) || String(o.sub || '').includes(term)) : options;
    const m = new Map();
    for (const o of list) { const g = o.group || ''; if (!m.has(g)) m.set(g, []); m.get(g).push(o); }
    return [...m.entries()];
  }, [options, q]);

  const pick = (o) => { onChange(o.value); setOpen(false); setQ(''); };

  return (
    <>
      <button type="button" aria-label={ariaLabel} aria-haspopup="dialog" disabled={disabled}
        onClick={() => setOpen(true)} style={{ ...triggerBox, opacity: disabled ? 0.6 : 1, ...style }}>
        {renderValue ? renderValue(current) : (
          <>
            {current?.icon && <span aria-hidden="true">{current.icon}</span>}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: current ? undefined : 'var(--text-4, #9aa1ab)' }}>
              {current ? current.label : placeholder}
            </span>
          </>
        )}
        <Chevron />
      </button>
      {open && (
        <Sheet title={title || ariaLabel || placeholder} sub={sub} onClose={() => { setOpen(false); setQ(''); }} labelId="admin-sheet-select" z={z}>
          {showSearch && (
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 חיפוש…" aria-label="חיפוש" style={{
              width: '100%', boxSizing: 'border-box', margin: '0.7rem 0 0.2rem', padding: '0.65rem 0.8rem', borderRadius: 12, border: 'none',
              background: 'var(--surface-3, #f2f4f7)', color: 'var(--text, #23272f)', fontSize: 'var(--fs-sm)', fontFamily: 'inherit'
            }} />
          )}
          <div role="listbox" style={{ marginTop: '0.5rem', maxHeight: '55vh', overflowY: 'auto' }}>
            {groups.length === 0 && <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-4, #9aa1ab)', fontSize: 'var(--fs-sm)' }}>לא נמצא</div>}
            {groups.map(([g, list]) => (
              <div key={g || '_'}>
                {g && <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--text-4, #888)', margin: '0.6rem 2px 0.2rem' }}>{g}</div>}
                {list.map((o) => {
                  const on = String(o.value) === String(value);
                  return (
                    <button key={o.value} type="button" role="option" aria-selected={on} onClick={() => pick(o)} style={{
                      display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '0.6rem 0.6rem', border: 'none', borderRadius: 12,
                      background: on ? 'var(--me-bg, #e8f0fe)' : 'transparent', color: on ? 'var(--me-fg, #14508f)' : 'var(--text, #23272f)',
                      fontWeight: on ? 800 : 600, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right'
                    }}>
                      {o.icon && <span aria-hidden="true" style={{ fontSize: 'var(--fs-md)', display: 'inline-flex' }}>{o.icon}</span>}
                      <span style={{ flex: 1, minWidth: 0 }}>
                        {o.label}
                        {o.sub && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', fontWeight: 500, color: 'var(--text-3, #6b7280)' }}>{o.sub}</span>}
                      </span>
                      {on && <span aria-hidden="true">✓</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

/**
 * בחירת ליגת כדורגל אחת - אותו בורר כמו אצל מנהל הליגה (קבוצות, מדינות,
 * חיפוש), בחלון מלמטה. z: מעל חלון אחר (חלון עריכה הוא 100000).
 */
export function LeagueSelect({ leagues, value, onChange, placeholder = 'בחירת ליגה', disabled, z }) {
  const [open, setOpen] = useState(false);
  const current = (leagues || []).find((l) => String(l._id) === String(value));
  return (
    <>
      <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)} style={{ ...triggerBox, opacity: disabled ? 0.6 : 1 }}>
        {current && <LeagueLogo league={current} size={22} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: current ? undefined : 'var(--text-4, #9aa1ab)' }}>
          {current ? current.name : placeholder}
        </span>
        <Chevron />
      </button>
      {open && (
        <Sheet title="⚽ איזו ליגה?" onClose={() => setOpen(false)} labelId="admin-league-select" z={z}>
          <div style={{ marginTop: '0.7rem' }}>
            <LeagueMultiPicker single leagues={leagues || []} value={new Set(value ? [value] : [])}
              onChange={(set) => { const [id] = [...set]; onChange(id); setOpen(false); }} />
          </div>
        </Sheet>
      )}
    </>
  );
}
