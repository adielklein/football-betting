import React, { useEffect, useRef, useState } from 'react';
import { API_URL } from '../../config';

// הצעות לשם שבוע חדש, בחלון "שבוע חדש".
//
// השרת בודק מה באמת משוחק בימים האלה (לוח המשחקים של 365, בכל התחרויות
// הפעילות) וממשיך את הסגנון והמספור של השמות הקודמים; כשיש מפתח AI, הוא גם
// מנסח הצעות (routes/weeks.js -> name-suggestions). לחיצה על הצעה ממלאת את
// השם, החודש והעונה. ההצעה הראשונה ממולאת לבד אם השדה עוד ריק.
// אלה רק הצעות: השדה נשאר טקסט חופשי, ואף פעם לא דורסים שם שהמנהל כתב.

const ddmm = (s) => (s ? `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}` : '');
const rangeLabel = (w) => `${w.kind === 'weekend' ? 'סופ"ש' : 'אמצע שבוע'} ${ddmm(w.from)}–${ddmm(w.to)}`;

const chip = (active) => ({
  border: `1.5px solid ${active ? 'var(--theme-primary, #3b5bdb)' : 'var(--border, #dde1e6)'}`,
  background: active ? 'var(--theme-primary, #3b5bdb)' : 'var(--surface, #fff)',
  color: active ? '#fff' : 'var(--text, #222)',
  borderRadius: 999, padding: '6px 12px', fontSize: 'var(--fs-sm)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit'
});

export default function WeekNameSuggestions({ currentName, onPick, onData }) {
  const [range, setRange] = useState(null); // null = ברירת המחדל של השרת
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const autoFilled = useRef(false);
  const nameRef = useRef(currentName);
  nameRef.current = currentName;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFailed(false);
    fetch(`${API_URL}/weeks/name-suggestions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(range || {})
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((j) => {
        if (!alive) return;
        setData(j);
        // מה הוצע - נשלח עם יצירת השבוע, כדי שהליגה תלמד מה המנהל בחר
        onData?.({ from: j.from, to: j.to, dayKind: j.facts?.dayKind, suggested: (j.suggestions || []).map(({ name, source }) => ({ name, source })) });
        // ממלאים לבד רק פעם אחת, ורק אם המנהל עוד לא הקליד שם
        const first = j.suggestions?.[0];
        if (first && !autoFilled.current && !nameRef.current) {
          autoFilled.current = true;
          onPick({ name: first.name, month: j.month, season: j.season });
        } else if (j.month) {
          onPick({ month: j.month, season: j.season });
        }
      })
      .catch(() => { if (alive) setFailed(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [range?.from, range?.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const facts = data?.facts;
  const comps = facts?.competitions || [];
  const windows = data?.windows || [];

  return (
    <div style={{ margin: '0.2rem 0 0.8rem' }}>
      {windows.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {windows.map((w) => {
            const active = data && w.from === data.from && w.to >= data.to && w.from <= data.to;
            return (
              <button key={w.kind} type="button" style={chip(active)} onClick={() => setRange({ from: w.from, to: w.to })}>
                📅 {rangeLabel(w)}
              </button>
            );
          })}
        </div>
      )}

      {loading && <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #888)' }}>✨ בודק מה משוחק בימים האלה...</div>}
      {failed && !loading && <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #888)' }}>לא הצלחתי להביא הצעות - אפשר לכתוב שם בעצמך</div>}

      {!loading && data && (
        <>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', marginBottom: 6, lineHeight: 1.5 }}>
            {comps.length
              ? <>משוחקים: {comps.map((c) => `${c.name}${c.rounds.length === 1 ? ` (${c.rounds[0]})` : ''}`).join(' · ')}</>
              : 'לא נמצאו משחקים בתחרויות הפעילות בימים האלה'}
            {facts?.holiday ? ` · ${facts.holiday}` : ''}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {data.suggestions.map((s) => (
              <button key={s.name} type="button" title={s.why} style={chip(s.name === currentName)}
                onClick={() => onPick({ name: s.name, month: data.month, season: data.season })}>
                {s.source === 'ai' ? '✨ ' : ''}{s.name}
              </button>
            ))}
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', marginTop: 6 }}>
            💡 הצעות בלבד - אפשר לערוך את השם או לכתוב כל שם אחר
            {data.learning?.samples ? ` · ההצעות לומדות מהשמות שבחרת (${data.learning.samples} שבועות)` : ''}
          </div>
        </>
      )}
    </div>
  );
}
