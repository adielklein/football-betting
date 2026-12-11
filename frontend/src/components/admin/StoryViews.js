import React, { useEffect, useMemo, useState } from 'react';
import { API_URL } from '../../config';
import { Segmented, SheetSelect, card } from './adminUi';
import Avatar from '../Avatar';

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

// מי צפה בסיפור השבוע / בסיכום החודשי והעונתי, ועד איזה מסך הגיע.
// הנתונים נאספים מ-StoryViewer (activity/story-progress), רק מהעדכון והלאה
export default function StoryViews() {
  const [kind, setKind] = useState('story');
  const [weeks, setWeeks] = useState([]);
  const [ref, setRef] = useState('');
  const [rows, setRows] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/weeks`).then((r) => (r.ok ? r.json() : [])).then((w) => setWeeks(Array.isArray(w) ? w : [])).catch(() => {});
  }, []);

  // שבועות שהניקוד שלהם חושב (רק אז יש סיפור), ותקופות לסיכום: חודשים ועונות
  const options = useMemo(() => {
    if (kind === 'story') {
      return weeks.filter((w) => w && w.scoresCalculatedAt)
        .sort((a, b) => new Date(b.scoresCalculatedAt) - new Date(a.scoresCalculatedAt))
        .map((w) => ({ value: String(w._id), label: w.name }));
    }
    const seen = new Map();
    weeks.filter((w) => w && w.season && w.active)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .forEach((w) => {
        const m = w.month || new Date(w.createdAt).getMonth() + 1;
        if (!seen.has(`${w.season}:season`)) seen.set(`${w.season}:season`, `כל עונת ${w.season}`);
        if (!seen.has(`${w.season}:${m}`)) seen.set(`${w.season}:${m}`, `${MONTHS[m - 1]} ${w.season}`);
      });
    // החודשים קודם (החדש ראשון), העונות בסוף
    const all = [...seen.entries()].map(([value, label]) => ({ value, label }));
    return [...all.filter((o) => !o.value.endsWith(':season')), ...all.filter((o) => o.value.endsWith(':season'))];
  }, [kind, weeks]);

  useEffect(() => { setRef(options[0]?.value || ''); }, [options]);

  useEffect(() => {
    if (!ref) { setRows([]); return undefined; }
    let alive = true;
    setRows(null);
    fetch(`${API_URL}/activity/story-views?kind=${kind}&ref=${encodeURIComponent(ref)}`)
      .then((r) => (r.ok ? r.json() : [])).then((j) => { if (alive) setRows(Array.isArray(j) ? j : []); })
      .catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [kind, ref]);

  const opened = (rows || []).filter((r) => r.views > 0 || r.seen > 0);
  const done = opened.filter((r) => r.total && r.seen >= r.total);
  const avg = opened.length ? opened.reduce((s, r) => s + r.seen, 0) / opened.length : 0;
  const total = Math.max(0, ...opened.map((r) => r.total));

  const kpi = { background: 'var(--surface-2, #f6f7f9)', borderRadius: 12, padding: '0.5rem', textAlign: 'center' };
  return (
    <div style={card}>
      <div style={{ fontWeight: 800, fontSize: 'var(--fs-md)', marginBottom: 2 }}>📖 מי צפה בסיכום</div>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', marginBottom: '0.6rem' }}>מי פתח את סיפור השבוע או את הסיכום החודשי, ועד איזה מסך הגיע.</div>
      <Segmented value={kind} onChange={setKind} ariaLabel="סוג הסיכום" options={[{ value: 'story', label: '📅 שבועי' }, { value: 'wrapped', label: '🗓️ חודשי' }]} />
      <div style={{ marginTop: 8 }}>
        {options.length ? (
          <SheetSelect value={ref} onChange={setRef} options={options} title={kind === 'story' ? 'איזה שבוע?' : 'איזו תקופה?'} ariaLabel="בחירת סיכום" />
        ) : (
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #6b7280)', padding: '0.5rem 0' }}>{kind === 'story' ? 'עוד אין שבוע עם ניקוד' : 'עוד אין תקופות'}</div>
        )}
      </div>
      {rows === null && <div style={{ textAlign: 'center', padding: '0.8rem', color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)' }}>טוען...</div>}
      {rows && rows.length > 0 && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 10 }}>
            <div style={kpi}><b style={{ display: 'block', fontSize: 'var(--fs-lg)' }}>{opened.length}/{rows.length}</b><small style={{ color: 'var(--text-3, #6b7280)' }}>פתחו</small></div>
            <div style={kpi}><b style={{ display: 'block', fontSize: 'var(--fs-lg)' }}>{done.length}</b><small style={{ color: 'var(--text-3, #6b7280)' }}>עד הסוף</small></div>
            <div style={kpi}><b style={{ display: 'block', fontSize: 'var(--fs-lg)' }}>{opened.length ? `${Math.round(avg * 10) / 10}/${total}` : '-'}</b><small style={{ color: 'var(--text-3, #6b7280)' }}>מסכים בממוצע</small></div>
          </div>
          <div style={{ marginTop: 6 }}>
            {rows.map((r) => {
              const open = r.views > 0 || r.seen > 0;
              const full = open && r.total && r.seen >= r.total;
              const status = !open ? 'לא פתח' : full ? '✓ עד הסוף' : r.seen <= 1 ? 'סגר מיד' : `${r.seen} מתוך ${r.total}`;
              const color = !open ? 'var(--text-4, #9ca3af)' : full ? '#16a34a' : '#d97706';
              const n = r.total || total || 0;
              return (
                <div key={r.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid var(--border, #eef0f3)', padding: '8px 0' }}>
                  <Avatar id={r.avatar} name={r.name} size={30} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b style={{ fontSize: 'var(--fs-sm)' }}>{r.name}</b>
                    {n > 0 && (
                      <div aria-hidden="true" style={{ display: 'flex', gap: 3, marginTop: 4 }}>
                        {Array.from({ length: n }, (_, k) => <i key={k} style={{ flex: '0 1 16px', height: 5, borderRadius: 9, background: k < r.seen ? '#22c55e' : 'var(--surface-3, #e5e7eb)' }} />)}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color, textAlign: 'left', minWidth: 62 }}>
                    {status}
                    {r.views > 1 && <small style={{ display: 'block', fontWeight: 600, color: 'var(--text-4, #9ca3af)' }}>{r.views === 2 ? 'פעמיים' : `${r.views} פעמים`}</small>}
                  </span>
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #9ca3af)', marginTop: 6 }}>נאסף מ-11.12.2026. צפיות לפני כן לא נספרו.</div>
        </>
      )}
      {rows && rows.length === 0 && ref && <div style={{ textAlign: 'center', padding: '0.8rem', color: 'var(--text-3, #6b7280)', fontSize: 'var(--fs-sm)' }}>אין שחקנים בליגה הזו</div>}
    </div>
  );
}
