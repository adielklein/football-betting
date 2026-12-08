import React, { useState } from 'react';

// כותרת מקטע בלשונית ההימורים (פתוחים / חי / הסתיימו), ישר על הדשא.
// לחיצה מקפלת את המקטע. המצב נזכר במכשיר, כדי שמי שקיפל את "הסתיימו"
// לא יצטרך לקפל שוב בכל כניסה.
const KEY = (id) => `bet_section_collapsed:${id}`;

export function useSectionOpen(id) {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(KEY(id)) !== '1'; } catch (e) { return true; }
  });
  const toggle = () => setOpen((was) => {
    try { localStorage.setItem(KEY(id), was ? '1' : '0'); } catch (e) { /* בלי שמירה */ }
    return !was;
  });
  return [open, toggle, setOpen];
}

export default function BetSection({ id, icon, title, count, open, onToggle, children }) {
  return (
    <section data-section={id} style={{ marginBottom: '0.25rem' }}>
      <button type="button" data-tour={`section-${id}`} onClick={onToggle} aria-expanded={open} style={{
        display: 'flex', alignItems: 'center', gap: '8px', width: '100%', margin: '0.7rem 0 0.5rem', padding: '0 4px',
        border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit',
        color: '#fff', fontWeight: 800, fontSize: 'var(--fs-md, 1rem)', textShadow: '0 1px 3px rgba(0,0,0,0.55)'
      }}>
        <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center' }}>{icon}</span>
        <span>{title}</span>
        <span style={{
          background: '#fff', color: '#23272f', textShadow: 'none', borderRadius: '999px', padding: '1px 9px',
          fontSize: 'var(--fs-xs, 0.8rem)', fontWeight: 800
        }}>{count}</span>
        <span aria-hidden="true" style={{ flex: 1, height: '2px', background: 'rgba(255,255,255,0.55)', borderRadius: '2px' }} />
        <span aria-hidden="true" style={{
          display: 'inline-block', transition: 'transform 0.2s', transform: open ? 'rotate(0deg)' : 'rotate(90deg)', fontSize: '0.9em'
        }}>▾</span>
      </button>
      {open && children}
    </section>
  );
}

// נקודה אדומה מהבהבת לכותרת "חי עכשיו"
export function LiveDot() {
  return <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#e53935', boxShadow: '0 0 0 4px rgba(229,57,53,0.25)', display: 'inline-block', animation: 'pulse 1.4s ease infinite' }} />;
}
