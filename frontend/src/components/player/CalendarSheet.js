import React, { useEffect, useState } from 'react';
import { buildIcs, icsEventCount } from '../../services/calendarIcs';
import { reportActivity } from '../../services/activity';

// "הוסף ליומן": חלון מלמטה שמכין קובץ יומן (‎.ics) למשחקי השבוע שעוד לא
// התחילו - כולם, או רק אלה שלא הימרתי עליהם - עם תזכורת לבחירה. הטלפון
// פותח את הקובץ ומציע להוסיף את המשחקים ליומן (services/calendarIcs.js).

const ALARMS = [{ v: 0, label: 'בלי' }, { v: 15, label: "15 דק'" }, { v: 30, label: "30 דק'" }, { v: 60, label: 'שעה' }];
const ALARM_KEY = 'calendar_alarm_min';

const hasBet = (b) => b && b.team1Goals != null && b.team1Goals !== '' && b.team2Goals != null && b.team2Goals !== '';

export default function CalendarSheet({ open, onClose, matches = [], bets = {}, weekName = '' }) {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [alarm, setAlarm] = useState(() => {
    try { const v = Number(localStorage.getItem(ALARM_KEY)); return Number.isFinite(v) && localStorage.getItem(ALARM_KEY) != null ? v : 30; } catch (e) { return 30; }
  });
  useEffect(() => { try { localStorage.setItem(ALARM_KEY, String(alarm)); } catch (e) { /* בלי שמירה */ } }, [alarm]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;

  const now = Date.now();
  const upcoming = matches.filter((m) => new Date(m.fullDate).getTime() > now)
    .sort((a, b) => new Date(a.fullDate) - new Date(b.fullDate));
  const missing = upcoming.filter((m) => !hasBet(bets[m._id]));
  const chosen = onlyMissing ? missing : upcoming;
  const first = chosen[0];
  const fmt = (d) => new Date(d).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

  const download = () => {
    const ics = buildIcs({ matches: chosen, bets, alarmMin: alarm, url: window.location.origin });
    if (icsEventCount(ics) === 0) return;
    reportActivity('calendar_add', { ref: `${chosen.length} משחקים${onlyMissing ? ' (רק בלי הימור)' : ''}${alarm ? ` · תזכורת ${alarm} דק' לפני` : ''}` });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = 'gamball-matches.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    onClose();
  };

  const opt = (active) => ({
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', width: '100%',
    padding: '0.75rem 0.8rem', borderRadius: '12px', marginTop: '0.45rem', cursor: 'pointer', textAlign: 'right',
    border: `1.5px solid ${active ? 'var(--theme-primary, #a50044)' : 'transparent'}`, background: 'var(--surface-2, #f8f9fc)',
    color: 'var(--text, #23272f)', fontWeight: 700, fontSize: 'var(--fs-sm)', fontFamily: 'inherit'
  });
  const dot = (active) => ({
    width: 20, height: 20, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box',
    border: active ? '6px solid var(--theme-primary, #a50044)' : '2px solid var(--border-2, #c9cdd4)'
  });

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cal-title" dir="rtl" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10400, background: 'rgba(0,0,0,0.42)', display: 'flex', alignItems: 'flex-end' }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        width: '100%', maxWidth: 560, margin: '0 auto', background: 'var(--surface, #fff)', color: 'var(--text, #23272f)',
        borderRadius: '22px 22px 0 0', padding: '0.8rem 1rem calc(1.1rem + env(safe-area-inset-bottom, 0px))',
        boxShadow: '0 -10px 40px rgba(0,0,0,0.25)', animation: 'slideUp .28s ease both'
      }}>
        <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 5, background: 'var(--border-2, #d6d9df)', margin: '0 auto 0.7rem' }} />
        <h3 id="cal-title" style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: 900 }}>📅 להוסיף ליומן</h3>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: '0.2rem' }}>
          המשחקים ייכנסו ליומן של הטלפון, עם ההימור שלך וקישור לאפליקציה
        </div>

        <button type="button" style={opt(!onlyMissing)} onClick={() => setOnlyMissing(false)} aria-pressed={!onlyMissing}>
          <span>כל {upcoming.length === 1 ? 'המשחק שנשאר' : `${upcoming.length} המשחקים שנשארו`} בשבוע</span><span style={dot(!onlyMissing)} />
        </button>
        <button type="button" style={{ ...opt(onlyMissing), opacity: missing.length ? 1 : 0.5 }} disabled={!missing.length} onClick={() => setOnlyMissing(true)} aria-pressed={onlyMissing}>
          <span>רק משחקים שלא הימרתי עליהם ({missing.length})</span><span style={dot(onlyMissing)} />
        </button>
        <div style={{ ...opt(false), cursor: 'default' }}>
          <span>תזכורת ביומן</span>
          <span style={{ display: 'flex', gap: '0.25rem' }}>
            {ALARMS.map((a) => (
              <button key={a.v} type="button" onClick={() => setAlarm(a.v)} aria-pressed={alarm === a.v} style={{
                border: 'none', borderRadius: '999px', padding: '0.25rem 0.55rem', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit',
                background: alarm === a.v ? 'var(--theme-primary, #a50044)' : 'var(--surface-3, #eceef2)', color: alarm === a.v ? '#fff' : 'var(--text-2, #3d434c)'
              }}>{a.label}</button>
            ))}
          </span>
        </div>

        {first && (
          <div style={{ marginTop: '0.7rem', borderRight: '4px solid var(--theme-primary, #a50044)', background: 'var(--surface-2, #f8f9fc)', borderRadius: '8px', padding: '0.5rem 0.7rem', fontSize: 'var(--fs-xs)' }}>
            <b style={{ fontSize: 'var(--fs-sm)' }}>⚽ {first.team1} - {first.team2}</b>
            <div style={{ color: 'var(--text-3, #5f6670)', marginTop: 2 }}>
              {fmt(first.fullDate)} · {hasBet(bets[first._id]) ? <>ההימור שלך: <bdi dir="ltr">{bets[first._id].team1Goals}-{bets[first._id].team2Goals}</bdi></> : 'עוד לא הימרת'}
            </div>
          </div>
        )}

        <button type="button" className="btn" onClick={download} disabled={!chosen.length} style={{
          width: '100%', marginTop: '0.8rem', padding: '0.8rem', borderRadius: '12px', border: 'none', fontWeight: 800, fontSize: 'var(--fs-sm)',
          color: '#fff', background: 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))', cursor: 'pointer'
        }}>
          {chosen.length ? `הוסף ${chosen.length === 1 ? 'משחק אחד' : `${chosen.length} משחקים`}` : 'אין משחקים להוספה'}
        </button>
      </div>
    </div>
  );
}
