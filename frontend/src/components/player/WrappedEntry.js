import React, { useEffect, useState } from 'react';
import StoryViewer from './StoryViewer';
import { API_URL } from '../../config';
import { wrappedSlides, periodLabel, MONTHS } from '../../services/wrappedSlides';

// Gamball Wrapped: כרטיס עם שני כפתורים (החודש / העונה) במסך הסטטיסטיקה,
// ופתיחה אוטומטית פעם אחת בתחילת כל חודש על החודש שעבר (auto).

const seenKey = (uid, p) => `wrapped_seen:${uid}:${p.season}:${p.month || 'season'}`;
const loadWrapped = (uid, p) => fetch(`${API_URL}/stats/wrapped/${uid}?season=${encodeURIComponent(p.season)}${p.month ? `&month=${p.month}` : ''}`)
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);

// התקופה הנוכחית לפי השבוע האחרון שהופעל
const currentPeriod = (weeks = []) => {
  const w = [...weeks].filter((x) => x && x.active && x.season)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  return w ? { season: w.season, month: w.month || new Date(w.createdAt).getMonth() + 1 } : null;
};

// מזהה הסיכום למעקב הצפייה (כמו בשרת: "עונה:חודש" או "עונה:season")
export const wrappedRef = (p) => `${p.season}:${p.month || 'season'}`;

export function WrappedCard({ user, weeks }) {
  const uid = user?._id || user?.id;
  const cur = currentPeriod(weeks);
  const [open, setOpen] = useState(null);
  const [openLabel, setOpenLabel] = useState('');
  const [openRef, setOpenRef] = useState('');
  const [busy, setBusy] = useState(false);
  if (!cur) return null;
  const show = async (p) => {
    setBusy(true);
    const w = await loadWrapped(uid, p);
    setBusy(false);
    const slides = wrappedSlides(w, periodLabel(p));
    if (slides.length) { setOpenLabel(periodLabel(p)); setOpenRef(wrappedRef(p)); setOpen(slides); }
  };
  const btn = {
    flex: 1, minHeight: 44, borderRadius: 12, border: 'none', fontWeight: 800, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit', color: '#fff'
  };
  return (
    <div className="card" data-tour="wrapped" style={{ marginTop: '0.75rem', marginBottom: '0.7rem', background: 'linear-gradient(135deg, #ef4444, #7c3aed)', color: '#fff' }}>
      <div style={{ fontWeight: 900, fontSize: 'var(--fs-md)' }}>🎁 Gamball Wrapped</div>
      <div style={{ fontSize: 'var(--fs-xs)', opacity: 0.9, margin: '0.15rem 0 0.6rem' }}>הבולים, הקבוצה שהכי עבדה לך, התואר שלך ועוד</div>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="button" disabled={busy} onClick={() => show(cur)} style={{ ...btn, background: 'rgba(255,255,255,0.22)' }}>{MONTHS[cur.month - 1]}</button>
        <button type="button" disabled={busy} onClick={() => show({ season: cur.season })} style={{ ...btn, background: 'rgba(0,0,0,0.22)' }}>כל העונה</button>
      </div>
      {open && <StoryViewer slides={open} onClose={() => setOpen(null)} labelledBy="wrapped-title" track={{ kind: 'wrapped_view', ref: openLabel }} progress={{ kind: 'wrapped', ref: openRef }} />}
    </div>
  );
}

// פתיחה אוטומטית: בשבעת הימים הראשונים של חודש, על החודש הקודם, פעם אחת
export function WrappedAuto({ user, weeks, blocked }) {
  const uid = user?._id || user?.id;
  const [slides, setSlides] = useState(null);
  const [period, setPeriod] = useState(null);
  useEffect(() => {
    if (blocked || !uid || !Array.isArray(weeks) || !weeks.length) return undefined;
    const now = new Date();
    if (now.getDate() > 7) return undefined;
    const month = now.getMonth() === 0 ? 12 : now.getMonth(); // החודש הקודם (1-12)
    const wk = weeks.find((w) => w && w.month === month && w.season);
    if (!wk) return undefined;
    const p = { season: wk.season, month };
    try { if (localStorage.getItem(seenKey(uid, p))) return undefined; } catch (e) { return undefined; }
    let alive = true;
    // מחכים שהמסך יתייצב, ולא פותחים מעל חלון אחר (סיור, סיפור השבוע)
    const t = setTimeout(async () => {
      if (document.querySelector('[role="dialog"]')) return;
      const w = await loadWrapped(uid, p);
      const s = wrappedSlides(w, periodLabel(p));
      if (!alive) return;
      try { localStorage.setItem(seenKey(uid, p), '1'); } catch (e) { /* בלי שמירה */ }
      if (s.length && !document.querySelector('[role="dialog"]')) { setPeriod(p); setSlides(s); }
    }, 6000);
    return () => { alive = false; clearTimeout(t); };
  }, [uid, weeks, blocked]);
  if (!slides) return null;
  return <StoryViewer slides={slides} onClose={() => setSlides(null)} labelledBy="wrapped-auto-title" key={period && period.month} track={{ kind: 'wrapped_view', ref: period ? periodLabel(period) : '' }} progress={period ? { kind: 'wrapped', ref: wrappedRef(period) } : null} />;
}
