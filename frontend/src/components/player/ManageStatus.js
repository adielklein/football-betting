import React, { useEffect, useState } from 'react';
import GoliSprite from '../GoliSprite';
import { SkeletonRows } from '../Skeleton';
import { getHebrewNameByEnglish } from '../../utils/teamLogos';
import { API_URL } from '../../config';
import { nudgeMissing } from '../../services/weekActions';
import { Sheet, primaryBtn } from './LeagueSheets';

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

const ghost = { ...primaryBtn, marginTop: '0.5rem', background: 'var(--surface-2, #f6f8fa)', color: 'var(--text, #23272f)', border: '1px solid var(--border, #e3e7eb)' };

// 🔔 תזכורת בלחיצה אחת: נשלחת מיד, רק למי שחסר לו הימור, ובטקסט קבוע
// (fixedNudge ב-backend/services/pendingBettors.js)
const hhmm = (d) => new Date(d).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function Nudge({ b, onSent }) {
  const [step, setStep] = useState('idle'); // idle / busy / done
  const [msg, setMsg] = useState('');
  // פעם בשעה (services/nudgeLimit.js בשרת)
  const wait = b.nudgeNextAt && new Date(b.nudgeNextAt) > new Date();
  const can = b.missing.filter((p) => p.canNotify).length;
  const off = b.missing.length - can;
  const to = (n) => (n === 1 ? 'שחקן אחד' : `-${n} שחקנים`);
  if (!b.missing.length) return null;
  const send = async () => {
    setStep('busy'); setMsg('');
    try {
      const r = await nudgeMissing(b.weekId);
      setMsg(r.users ? `✅ התזכורת נשלחה ל${to(r.users)}` : 'התזכורת לא הגיעה לאף מכשיר');
      setStep('done');
      if (r.users) onSent();
    } catch (e) { setMsg(e.message || 'השליחה נכשלה. נסו שוב'); setStep('idle'); }
  };
  if (step === 'done') return <div role="status" style={{ marginTop: '0.8rem', padding: '0.7rem', borderRadius: 12, background: TONES.good.bg, color: TONES.good.fg, fontSize: 'var(--fs-sm)', fontWeight: 800 }}>{msg}</div>;
  return (
    <>
      {can > 0 && wait && <div role="status" style={{ marginTop: '0.8rem', padding: '0.7rem', borderRadius: 12, background: TONES.calm.bg, color: TONES.calm.fg, fontSize: 'var(--fs-sm)', fontWeight: 700, textAlign: 'center' }}>🔔 נשלחה תזכורת. אפשר לשלוח שוב מ-{hhmm(b.nudgeNextAt)}</div>}
      {can > 0 && !wait && <button type="button" disabled={step === 'busy'} style={{ ...primaryBtn, opacity: step === 'busy' ? 0.6 : 1 }} onClick={send}>{step === 'busy' ? 'שולח...' : `🔔 לשלוח תזכורת ל${to(can)}`}</button>}
      {msg && <div role="alert" style={{ marginTop: 6, color: TONES.bad.fg, fontSize: 'var(--fs-sm)', fontWeight: 700 }}>{msg}</div>}
      {off > 0 && <div style={{ ...muted, marginTop: 6 }}>🔕 התזכורת לא תגיע ל{to(off)} בלי התראות פעילות</div>}
    </>
  );
}

// מי הימר ומי לא, שם אחרי שם. רואים רק אם וכמה - לא את הניחוש עצמו
function BettorsSheet({ b, onClose, onWeek, onSent }) {
  const groups = [
    { tone: 'bad', title: 'עוד לא הימרו בכלל', list: b.missing.filter((p) => p.missing >= b.openMatches) },
    { tone: 'warn', title: 'הימרו רק על חלק', list: b.missing.filter((p) => p.missing < b.openMatches), note: (p) => `${b.openMatches - p.missing} מתוך ${b.openMatches}` },
    { tone: 'good', title: 'הימרו על הכל', list: b.complete || [], note: () => '✓' }
  ].filter((g) => g.list.length);
  return (
    <Sheet title="👥 מי הימר" labelId="bettors-title" onClose={onClose}
      sub={`${b.weekName} · ${b.openMatches === 1 ? 'משחק אחד פתוח' : `${b.openMatches} משחקים פתוחים`}${b.nextLock ? ` · נעילה ${inTime(b.nextLock)}` : ''}`}>
      <Nudge b={b} onSent={onSent} />
      {groups.map((g) => (
        <section key={g.title} style={{ marginTop: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.7rem', borderRadius: 10, background: TONES[g.tone].bg, color: TONES[g.tone].fg, fontSize: 'var(--fs-sm)', fontWeight: 800 }}>
            <span>{g.title}</span><span>{g.list.length}</span>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: '0 0.7rem' }}>
            {g.list.map((p, i) => (
              <li key={p.userId} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '0.5rem 0', borderTop: i ? '1px solid var(--border, #eef0f3)' : 'none', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.name}{p.canNotify === false && <span title="ההתראות כבויות" aria-label="ההתראות כבויות"> 🔕</span>}</span>
                {g.note && <span style={{ flex: 'none', fontWeight: 700, color: TONES[g.tone].fg }}>{g.note(p)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <button type="button" onClick={onWeek} style={ghost}>למסך השבועות</button>
    </Sheet>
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
  const [who, setWho] = useState(false); // חלון "מי הימר"
  const get = () => fetch(`${API_URL}/private-leagues/${league._id}/status`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // אחרי שליחת תזכורת: מרעננים, כדי שהחלון ידע ממתי אפשר לשלוח שוב
  const load = () => get().then((d) => { if (d) setS(d); });
  useEffect(() => {
    let alive = true;
    get().then((d) => { if (alive) setS(d); });
    return () => { alive = false; };
  }, [league._id]); // eslint-disable-line react-hooks/exhaustive-deps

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
      <Todo key="pay" icon="⏳" tone="warn" onClick={() => onTab('members')} cta="לאישור"
        title={s.pay.pending.length === 1 ? 'תשלום אחד מחכה לאישור' : `${s.pay.pending.length} תשלומים מחכים לאישור`}
        sub={s.pay.pending.map((p) => p.name).join(', ')} />
    )] : [])
  ];
  const allGood = b && b.missing.length === 0 && (!s.pay || !s.pay.unpaid.length) && !s.idle.length && !todos.length;

  return (
    <div style={{ animation: 'scaleIn 0.2s ease' }}>
      <div style={card}>
        <div style={{ marginBottom: '0.7rem' }}>
          <b style={{ fontSize: 'var(--fs-md)', display: 'block' }}>📊 מצב הליגה</b>
          <span style={muted}>{b ? b.weekName : 'אין שבוע פתוח להימורים'}{b?.nextLock && <b style={{ color: 'var(--text, #23272f)', whiteSpace: 'nowrap' }}> · נעילה {inTime(b.nextLock)}</b>}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {b ? (
            <Tile tone={b.missing.length ? 'bad' : 'good'} n={b.missing.length} of={b.players} onClick={() => setWho(true)}
              label={b.missing.length ? 'עוד לא הימרו על הכל' : 'כולם הימרו 🎉'}
              chips={b.missing.map((p) => (p.missing < b.openMatches ? `${p.name} · חסרים ${p.missing}` : p.name))} foot="לרשימה המלאה ›" />
          ) : (
            <Tile tone="calm" n="–" label="אין שבוע פתוח" foot="לפתיחת שבוע" onClick={() => onTab('weeks')} />
          )}
          {s.pay ? (
            <Tile tone={s.pay.unpaid.length ? 'warn' : 'good'} n={s.pay.unpaid.length} onClick={() => onTab('members')}
              label={s.pay.unpaid.length ? `לא שילמו ב${monthName}` : `כולם שילמו ב${monthName}`}
              chips={s.pay.unpaid.map((p) => p.name)} />
          ) : (
            <Tile tone="calm" n="–" label="אין קישור תשלום" foot="להגדרה" onClick={() => onTab('settings:pay')} />
          )}
          <Tile tone={s.idle.length ? 'warn' : 'good'} n={s.idle.length} onClick={() => onTab('members')}
            label={s.idle.length ? `לא נכנסו ${s.idleDays}+ ימים` : 'כולם פעילים'}
            chips={s.idle.map((p) => `${p.name} · ${agoDays(p.days)}`)} />
          {b ? (
            <Tile tone="good" n={b.done} of={b.players} onClick={() => setWho(true)} label="הימרו על הכל ✓"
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
      <div style={{ ...muted, textAlign: 'center' }}>לחיצה על ריבוע פותחת את הפירוט או את הלשונית המתאימה</div>
      {who && b && <BettorsSheet b={b} onSent={load} onClose={() => setWho(false)} onWeek={() => { setWho(false); onTab('weeks'); }} />}
    </div>
  );
}
