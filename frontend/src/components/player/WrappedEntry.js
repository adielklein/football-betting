import React, { useEffect, useState } from 'react';
import StoryViewer from './StoryViewer';
import MonthRace from './MonthRace';
import { raceMonths } from '../../services/monthRace';
import { toast } from '../../services/toast';
import { API_URL } from '../../config';
import { wrappedSlides, periodLabel, MONTHS } from '../../services/wrappedSlides';

// Gamball Wrapped: כרטיס עם שני כפתורים (החודש / העונה) במסך הסטטיסטיקה,
// ופתיחה אוטומטית פעם אחת בתחילת כל חודש על החודש שעבר (auto). לפני הסיכום
// מוצג המרוץ של החודש (MonthRace), ואפשר לפתוח מרוץ של כל חודש בעונה.

const seenKey = (uid, p) => `wrapped_seen:${uid}:${p.season}:${p.month || 'season'}`;
const loadWrapped = (uid, p) => fetch(`${API_URL}/stats/wrapped/${uid}?season=${encodeURIComponent(p.season)}${p.month ? `&month=${p.month}` : ''}`)
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);

const loadRace = (p) => fetch(`${API_URL}/stats/month-race?season=${encodeURIComponent(p.season)}&month=${p.month}`)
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
  const [race, setRace] = useState(null); // { p, data, slides }
  if (!cur) return null;
  const show = async (p) => {
    setBusy(true);
    const w = await loadWrapped(uid, p);
    setBusy(false);
    const slides = wrappedSlides(w, periodLabel(p));
    if (slides.length) { setOpenLabel(periodLabel(p)); setOpenRef(wrappedRef(p)); setOpen(slides); }
  };
  const showRace = async (p) => {
    setBusy(true);
    const [data, w] = await Promise.all([loadRace(p), loadWrapped(uid, p)]);
    setBusy(false);
    if (data) setRace({ p, data, slides: wrappedSlides(w, periodLabel(p)) });
    else toast.info(`עוד אין תוצאות ב${MONTHS[p.month - 1]}`);
  };
  const toSummary = ({ p, slides }) => { setOpenLabel(periodLabel(p)); setOpenRef(wrappedRef(p)); setRace(null); setOpen(slides); };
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
      <div style={{ fontWeight: 800, fontSize: 'var(--fs-sm)', margin: '0.8rem 0 0.4rem' }}>🏁 המרוץ של החודש</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
        {raceMonths(weeks).map((p) => (
          <button key={p.month} type="button" disabled={busy} onClick={() => showRace(p)} aria-label={`המרוץ של ${MONTHS[p.month - 1]}`}
            style={{ ...btn, flex: '0 1 auto', minHeight: 40, padding: '0 0.9rem', background: '#fff', color: '#7c1d4f' }}>▶ {MONTHS[p.month - 1]}</button>
        ))}
      </div>
      {race && <MonthRace race={race.data} userId={uid} month={race.p.month} onClose={() => setRace(null)} onSummary={race.slides.length ? () => toSummary(race) : null} />}
      {open && <StoryViewer slides={open} onClose={() => setOpen(null)} labelledBy="wrapped-title" track={{ kind: 'wrapped_view', ref: openLabel }} progress={{ kind: 'wrapped', ref: openRef }} />}
    </div>
  );
}

// פתיחה אוטומטית: בשבעת הימים הראשונים של חודש, על החודש הקודם, פעם אחת
export function WrappedAuto({ user, weeks, blocked }) {
  const uid = user?._id || user?.id;
  const [slides, setSlides] = useState(null);
  const [period, setPeriod] = useState(null);
  const [race, setRace] = useState(null);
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
      const [w, r] = await Promise.all([loadWrapped(uid, p), loadRace(p)]);
      const s = wrappedSlides(w, periodLabel(p));
      // נשאר משחק של החודש שעוד לא נגמר - מחכים לפתיחה הבאה, כדי לא להכריז על סוף מוקדם
      if (!alive || (r && r.complete === false)) return;
      const inRace = !!r && r.players.some((x) => x.id === String(uid));
      try { localStorage.setItem(seenKey(uid, p), '1'); } catch (e) { /* בלי שמירה */ }
      if ((s.length || inRace) && !document.querySelector('[role="dialog"]')) { setPeriod(p); setSlides(s); setRace(inRace ? r : null); }
    }, 6000);
    return () => { alive = false; clearTimeout(t); };
  }, [uid, weeks, blocked]);
  if (!slides) return null;
  // קודם המרוץ של כולם, וממנו לסיכום האישי
  if (race) return <MonthRace race={race} userId={uid} month={period.month} onClose={() => { setRace(null); setSlides(null); }} onSummary={slides.length ? () => setRace(null) : null} />;
  if (!slides.length) return null;
  return <StoryViewer slides={slides} onClose={() => setSlides(null)} labelledBy="wrapped-auto-title" key={period && period.month} track={{ kind: 'wrapped_view', ref: period ? periodLabel(period) : '' }} progress={period ? { kind: 'wrapped', ref: wrappedRef(period) } : null} />;
}
