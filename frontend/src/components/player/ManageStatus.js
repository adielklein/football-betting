import React, { useEffect, useState } from 'react';
import GoliSprite from '../GoliSprite';
import { SkeletonRows } from '../Skeleton';
import { getHebrewNameByEnglish } from '../../utils/teamLogos';
import { API_URL } from '../../config';

// 📊 מצב הליגה - הלשונית הראשונה במסך הניהול. מה שמנהל רוצה לדעת במבט
// אחד, וכל ריבוע מוביל ללשונית שבה מטפלים בזה (backend/services/leagueStatus.js)

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const card = { background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.05)' };
const muted = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' };

// הצבעים כזוגות רקע/טקסט, כמו בשאר האפליקציה, כדי שיעבדו גם במצב כהה
const TONES = {
  bad: { bg: 'var(--bad-bg, #fef2f2)', fg: 'var(--bad-fg, #b91c1c)' },
  warn: { bg: 'var(--warn-bg, #fffbeb)', fg: 'var(--warn-fg, #b45309)' },
  good: { bg: 'var(--good-bg, #ecfdf5)', fg: 'var(--good-fg, #1a6b35)' },
  calm: { bg: 'var(--surface-2, #f6f8fa)', fg: 'var(--text-3, #5f6670)' }
};

const inTime = (at) => {
  if (!at) return null;
  const h = (new Date(at) - Date.now()) / 3600000;
  if (h < 1) return `בעוד ${Math.max(1, Math.round(h * 60))} דק׳`;
  if (h < 24) return `בעוד ${Math.round(h)} שע׳`;
  const d = Math.round(h / 24);
  return d === 1 ? 'מחר' : `בעוד ${d} ימים`;
};
const agoDays = (d) => (d == null ? 'מעל 90 יום' : `${d} ימים`);

function Chips({ items, max = 5 }) {
  if (!items.length) return null;
  const shown = items.slice(0, max);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 7 }}>
      {shown.map((t) => (
        <span key={t} style={{ background: 'var(--surface, #fff)', border: '1px solid var(--border, #e3e7eb)', borderRadius: 20, padding: '1px 8px', fontSize: 'var(--fs-xs)', fontWeight: 600, color: 'var(--text, #23272f)', whiteSpace: 'nowrap' }}>{t}</span>
      ))}
      {items.length > max && <span style={{ ...muted, fontWeight: 700, padding: '1px 2px' }}>+{items.length - max}</span>}
    </div>
  );
}

function Tile({ tone, n, of, label, chips, foot, onClick }) {
  const t = TONES[tone];
  return (
    <button type="button" onClick={onClick} style={{
      textAlign: 'start', border: 'none', borderRadius: 14, padding: '0.7rem', background: t.bg, cursor: 'pointer', fontFamily: 'inherit',
      display: 'flex', flexDirection: 'column', minWidth: 0, color: 'var(--text, #23272f)'
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
        <span style={{ fontSize: '1.7rem', fontWeight: 900, lineHeight: 1, color: t.fg }}>{n}</span>
        {of != null && <span style={{ ...muted, fontWeight: 700 }}>/ {of}</span>}
      </div>
      <div style={{ fontSize: 'var(--fs-sm)', fontWeight: 700, marginTop: 4 }}>{label}</div>
      {chips && <Chips items={chips} />}
      {foot && <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: t.fg, marginTop: 'auto', paddingTop: 6 }}>{foot}</div>}
    </button>
  );
}

function Todo({ icon, tone, title, sub, cta, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '0.6rem 0', border: 'none', borderTop: '1px solid var(--border, #eef0f3)',
      background: 'transparent', textAlign: 'start', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text, #23272f)'
    }}>
      <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, background: TONES[tone].bg }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 'var(--fs-sm)' }}>{title}</b>
        <span style={{ ...muted, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
      </span>
      <span style={{ flex: 'none', fontSize: 'var(--fs-xs)', fontWeight: 800, color: 'var(--theme-primary-text, #a50044)', whiteSpace: 'nowrap' }}>{cta} ›</span>
    </button>
  );
}

export default function ManageStatus({ league, onTab }) {
  const [s, setS] = useState(undefined);
  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/private-leagues/${league._id}/status`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (alive) setS(d); });
    return () => { alive = false; };
  }, [league._id]);

  if (s === undefined) return <SkeletonRows rows={5} label="בודק את מצב הליגה..." />;
  if (!s) return <div style={{ ...card, textAlign: 'center', ...muted }}>לא הצלחתי לטעון את מצב הליגה. נסו שוב עוד רגע</div>;

  const b = s.betting;
  const monthName = MONTHS[new Date().getMonth()];
  // משחקים בלי תוצאה, לפי שבוע
  const byWeek = [];
  for (const m of s.noResult) {
    let g = byWeek.find((x) => x.weekId === m.weekId);
    if (!g) { g = { weekId: m.weekId, weekName: m.weekName, list: [] }; byWeek.push(g); }
    g.list.push(m);
  }
  const todos = [
    ...byWeek.map((g) => (
      <Todo key={g.weekId} icon="⚽" tone="bad" onClick={() => onTab('weeks')} cta="לשבוע"
        title={g.list.length === 1 ? 'משחק אחד בלי תוצאה' : `${g.list.length} משחקים בלי תוצאה`}
        sub={`${g.weekName} · ${g.list.slice(0, 2).map((m) => `${getHebrewNameByEnglish(m.team1) || m.team1}–${getHebrewNameByEnglish(m.team2) || m.team2}`).join(', ')}`} />
    )),
    ...(s.pay?.pending?.length ? [(
      <Todo key="pay" icon="⏳" tone="warn" onClick={() => onTab('pay')} cta="לאישור"
        title={s.pay.pending.length === 1 ? 'תשלום אחד מחכה לאישור' : `${s.pay.pending.length} תשלומים מחכים לאישור`}
        sub={s.pay.pending.map((p) => p.name).join(', ')} />
    )] : [])
  ];
  const allGood = b && b.missing.length === 0 && (!s.pay || !s.pay.unpaid.length) && !s.idle.length && !todos.length;

  return (
    <div style={{ animation: 'scaleIn 0.2s ease' }}>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: '0.7rem' }}>
          <b style={{ fontSize: 'var(--fs-md)' }}>📊 מצב הליגה</b>
          <span style={{ ...muted, marginInlineStart: 'auto', textAlign: 'end' }}>
            {b ? `${b.weekName}${b.nextLock ? ` · נעילה ${inTime(b.nextLock)}` : ''}` : 'אין שבוע פתוח להימורים'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {b ? (
            <Tile tone={b.missing.length ? 'bad' : 'good'} n={b.missing.length} of={b.players} onClick={() => onTab('weeks')}
              label={b.missing.length ? 'עוד לא הימרו על הכל' : 'כולם הימרו 🎉'}
              chips={b.missing.map((p) => (p.missing < b.openMatches ? `${p.name} · חסרים ${p.missing}` : p.name))} />
          ) : (
            <Tile tone="calm" n="–" label="אין שבוע פתוח" foot="לפתיחת שבוע" onClick={() => onTab('weeks')} />
          )}
          {s.pay ? (
            <Tile tone={s.pay.unpaid.length ? 'warn' : 'good'} n={s.pay.unpaid.length} onClick={() => onTab('pay')}
              label={s.pay.unpaid.length ? `לא שילמו ב${monthName}` : `כולם שילמו ב${monthName}`}
              chips={s.pay.unpaid.map((p) => p.name)} />
          ) : (
            <Tile tone="calm" n="–" label="אין קישור תשלום" foot="להגדרה" onClick={() => onTab('pay')} />
          )}
          <Tile tone={s.idle.length ? 'warn' : 'good'} n={s.idle.length} onClick={() => onTab('members')}
            label={s.idle.length ? `לא נכנסו ${s.idleDays}+ ימים` : 'כולם פעילים'}
            chips={s.idle.map((p) => `${p.name} · ${agoDays(p.days)}`)} />
          {b ? (
            <Tile tone="good" n={b.done} of={b.players} onClick={() => onTab('weeks')} label="הימרו על הכל ✓"
              foot={b.players ? `${Math.round((b.done / b.players) * 100)}% מהליגה` : null} />
          ) : (
            <Tile tone="calm" n={s.players} label="חברים בליגה" onClick={() => onTab('members')} />
          )}
        </div>
      </div>

      <div style={card}>
        <b style={{ fontSize: 'var(--fs-md)', display: 'block', marginBottom: '0.3rem' }}>📋 לטיפול</b>
        {todos.length ? todos : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 6 }}>
            <GoliSprite mood={allGood ? 'celebrate' : 'idle'} size={46} talk={false} />
            <span style={{ fontSize: 'var(--fs-sm)', fontWeight: 700 }}>{allGood ? 'הכל מסודר. ליגה למופת 👌' : 'אין כרגע משהו שמחכה לך'}</span>
          </div>
        )}
      </div>
      <div style={{ ...muted, textAlign: 'center' }}>לחיצה על ריבוע פותחת את הלשונית המתאימה</div>
    </div>
  );
}
