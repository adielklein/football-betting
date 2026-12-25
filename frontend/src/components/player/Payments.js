import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { toast } from '../../services/toast';
import { Sheet, primaryBtn, inputStyle } from './LeagueSheets';

// 💳 תשלום חודשי לליגה - בביט, בלי חיבור לשום מערכת כספים (routes/payments.js).
//   PayStrip      - פס דק בראש מסך ההימורים, רק למי שעוד לא סימן ששילם החודש.
//                   לחיצה פותחת חלון: "לתשלום בביט" (הקישור של הליגה) ו"שילמתי"
//   PaymentsPanel - למנהל הליגה: הקישור, ורשימת החברים לחודש עם אישור בלחיצה.
// מי שילם רואה רק מנהל הליגה.

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const monthName = (key) => MONTHS[Number(String(key || '').slice(5, 7)) - 1] || '';
const json = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'הפעולה נכשלה'); return j; };
const send = (url, method, body) => fetch(`${API_URL}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(json);
const BIT = '#1a8a8f';

export function PayStrip({ leagueId }) {
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // נטען מחדש כשחוזרים לאפליקציה, וכל 30 שניות בזמן שמחכים לאישור - כך
  // הפס נעלם מיד אחרי שמנהל הליגה מאשר, בלי לרענן את הדף
  useEffect(() => {
    let alive = true;
    setInfo(null);
    const load = () => fetch(`${API_URL}/payments/mine`).then(json).then((x) => { if (alive) setInfo(x); }).catch(() => {});
    load();
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); clearInterval(t); };
  }, [leagueId]);
  // אחרי "שילמתי" הפס יורד מיד (גם לפני שמנהל הליגה אישר)
  if (!info || !info.link || info.status !== 'none') return null;
  const pending = info.status === 'pending';
  const month = monthName(info.month);
  const paid = async () => {
    setBusy(true);
    try { setInfo(await send('/payments/mine', 'POST')); setOpen(false); toast.success('תודה! מנהל הליגה יאשר בקרוב'); } catch (e) { toast.error(e.message); }
    setBusy(false);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} style={{
        width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '0 0 0.6rem',
        padding: '0.55rem 0.7rem', borderRadius: 14, border: 'none', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right',
        background: pending ? 'var(--surface, #fff)' : BIT, color: pending ? 'var(--text, #23272f)' : '#fff',
        boxShadow: '0 1px 3px rgba(0,0,0,0.06), 0 4px 14px rgba(0,0,0,0.06)', fontSize: 'var(--fs-sm)', fontWeight: 700
      }}>
        <span>{pending ? `⏳ ${month}: ממתין לאישור מנהל הליגה` : `💳 עוד לא שולם ${month}`}</span>
        {!pending && <span style={{ background: '#fff', color: BIT, borderRadius: 999, padding: '0.25rem 0.75rem', fontWeight: 800, flexShrink: 0 }}>תשלום</span>}
      </button>
      {open && (
        <Sheet title={`💳 תשלום חודש ${month}`} onClose={() => setOpen(false)} labelId="pay-sheet-title">
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-2, #444)', lineHeight: 1.6, marginTop: '0.4rem' }}>
            התשלום בקבוצת הביט של הליגה. אחרי שמשלמים - לוחצים "שילמתי", ומנהל הליגה יאשר.
          </div>
          <a href={info.link} target="_blank" rel="noopener noreferrer" style={{ ...primaryBtn, display: 'block', textAlign: 'center', textDecoration: 'none', boxSizing: 'border-box', background: BIT }}>לתשלום בביט ↗</a>
          {pending
            ? <div style={{ marginTop: '0.7rem', textAlign: 'center', fontSize: 'var(--fs-sm)', color: 'var(--text-3, #5f6670)' }}>⏳ כבר סימנת ששילמת. מחכים לאישור מנהל הליגה</div>
            : <button type="button" disabled={busy} onClick={paid} style={{ ...primaryBtn, marginTop: '0.5rem', background: 'var(--surface-2, #f1f3f6)', color: 'var(--text, #23272f)', border: '1.5px solid var(--border, #e5e7eb)' }}>{busy ? 'רגע...' : '✓ שילמתי'}</button>}
        </Sheet>
      )}
    </>
  );
}

const prevMonth = (key, d) => {
  const [y, m] = key.split('-').map(Number);
  const t = new Date(y, m - 1 + d, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
};
const dayMonth = (d) => { const t = new Date(d); return `${t.getDate()}.${t.getMonth() + 1}`; };
const ICON = { paid: '✅', pending: '⏳', none: '❌' };
const ORDER = { pending: 0, none: 1, paid: 2 };
const card = { background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.05)' };
const soft = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', borderRadius: 12, padding: '0.45rem 0.75rem', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit' };

// setupOnly: רק הקישור והתזכורת. בניהול הליגה הרשימה עצמה יושבת בלשונית חברים
export function PaymentsPanel({ league, setupOnly = false }) {
  const [data, setData] = useState(null);
  const [month, setMonth] = useState(null);
  const [link, setLink] = useState('');
  const load = useCallback(async (m) => {
    try {
      const x = await fetch(`${API_URL}/payments/league/${league._id}${m ? `?month=${m}` : ''}`).then(json);
      setData(x); setMonth(x.month); setLink((l) => (m ? l : x.link));
    } catch (e) { toast.error(e.message); }
  }, [league._id]);
  useEffect(() => { load(null); }, [load]);

  const saveLink = async () => {
    try { await send(`/private-leagues/${league._id}`, 'PATCH', { payLink: link.trim() }); setData((d) => ({ ...d, link: link.trim() })); toast.success(link.trim() ? 'הקישור נשמר' : 'התשלום בוטל בליגה'); } catch (e) { toast.error(e.message); }
  };
  const setStatus = async (row, status) => {
    try {
      await send(`/payments/league/${league._id}/${row.userId}`, 'PUT', { status, month });
      setData((d) => ({ ...d, rows: d.rows.map((r) => (String(r.userId) === String(row.userId) ? { ...r, status, confirmedAt: status === 'paid' ? new Date().toISOString() : null } : r)) }));
    } catch (e) { toast.error(e.message); }
  };
  if (!data) return <div style={{ ...card, textAlign: 'center', color: 'var(--text-3, #5f6670)' }}>טוען...</div>;
  const rows = [...data.rows].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name, 'he'));
  const paidN = rows.filter((r) => r.status === 'paid').length;
  const isCurrent = month === data.current;
  return (
    <div>
      <div style={card} data-tour="manage-paylink">
        <b style={{ fontSize: 'var(--fs-sm)' }}>🔗 קישור לקבוצת הביט</b>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', margin: '4px 0 8px' }}>מעתיקים את הקישור מביט. כשיש קישור - מי שלא שילם רואה פס קטן במסך ההימורים. בלי קישור אין תשלום בליגה</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." dir="ltr" style={{ ...inputStyle, fontSize: 'var(--fs-sm)' }} aria-label="קישור לקבוצת הביט" />
          <button type="button" style={soft} disabled={link.trim() === (data.link || '')} onClick={saveLink}>שמירה</button>
        </div>
      </div>
      {data.link && <PayReminderCard leagueId={league._id} />}
      {data.link && setupOnly && <div style={{ ...card, fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>מי שילם ומי לא - בלשונית חברים</div>}
      {data.link && !setupOnly && (
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <button type="button" aria-label="החודש הקודם" style={{ ...soft, padding: '0.2rem 0.55rem' }} onClick={() => load(prevMonth(month, -1))}>›</button>
            <b style={{ flex: 1, textAlign: 'center', fontSize: 'var(--fs-sm)' }}>תשלומים · {monthName(month)} {month.slice(0, 4)}</b>
            <button type="button" aria-label="החודש הבא" style={{ ...soft, padding: '0.2rem 0.55rem' }} disabled={isCurrent} onClick={() => load(prevMonth(month, 1))}>‹</button>
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', textAlign: 'center', marginBottom: 4 }}>{paidN}/{rows.length} שולם · רק מנהלי הליגה רואים את הרשימה</div>
          {rows.map((r) => (
            <div key={r.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.5rem 0', borderTop: '1px solid var(--border, #eceef1)' }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-sm)' }}>{ICON[r.status]} <b>{r.name}</b>
                {r.status === 'pending' && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}> · סימנו ששילמו</span>}
              </span>
              {r.status === 'pending' && <button type="button" style={{ ...soft, background: BIT, color: '#fff', borderColor: 'transparent' }} onClick={() => setStatus(r, 'paid')}>אישור</button>}
              {r.status === 'none' && <button type="button" style={{ ...soft, fontSize: 'var(--fs-xs)' }} onClick={() => setStatus(r, 'paid')}>סימון כשולם</button>}
              {r.status === 'paid' && (
                <button type="button" title="ביטול" style={{ ...soft, fontSize: 'var(--fs-xs)', color: 'var(--good-fg, #2e7d32)' }} onClick={() => window.confirm(`לבטל את התשלום של ${r.name}?`) && setStatus(r, 'none')}>
                  שולם{r.confirmedAt ? ` · ${dayMonth(r.confirmedAt)}` : ''} ✕
                </button>
              )}
            </div>
          ))}
          {rows.length === 0 && <div style={{ color: 'var(--text-3, #5f6670)', fontSize: 'var(--fs-sm)' }}>אין חברים בליגה</div>}
        </div>
      )}
    </div>
  );
}

// 🔔 תזכורת אוטומטית למי שלא שילם (services/payReminder.js בשרת): כמה ימים
// לפני סוף החודש, באיזו שעה ובאיזה טקסט. רק למי שלא סימן "שילמתי"
const DAY_LABEL = { 0: 'ביום האחרון', 3: '3 ימים לפני', 5: '5 ימים לפני', 7: 'שבוע לפני' };
const chip = (on) => ({
  border: `1.5px solid ${on ? 'var(--theme-primary, #a50044)' : 'var(--border, #e5e7eb)'}`,
  background: on ? 'var(--theme-primary-soft, #fff5f8)' : 'var(--surface, #fff)',
  color: on ? 'var(--theme-primary-text, #a50044)' : 'var(--text-2, #4b5563)',
  borderRadius: 10, padding: '0.35rem 0.6rem', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit'
});

function PayReminderCard({ leagueId }) {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState({ customTitle: '', customBody: '' });
  const url = `/payments/league/${leagueId}/reminder`;
  useEffect(() => {
    fetch(`${API_URL}${url}`).then(json).then((x) => { setR(x); setCustom({ customTitle: x.customTitle, customBody: x.customBody }); }).catch(() => {});
  }, [url]);
  if (!r) return null;

  const save = async (patch) => {
    const prev = r;
    setR({ ...r, ...patch });
    try { setR(await send(url, 'PUT', patch)); } catch (e) { setR(prev); toast.error(e.message); }
  };
  const sendNow = async () => {
    if (!window.confirm(`לשלוח עכשיו תזכורת ל-${r.unpaid} שעוד לא שילמו?`)) return;
    setBusy(true);
    try {
      const x = await send(`${url}/send`, 'POST');
      toast.success(x.message || `נשלח · הגיע ל-${x.reached} מתוך ${x.recipients}`);
    } catch (e) { toast.error(e.message); }
    setBusy(false);
  };
  const opts = [{ key: 'random', title: '🎲 מתחלף כל פעם', body: 'אחד מהטקסטים למטה, באקראי' }, ...r.texts, { key: 'custom', title: '✏️ טקסט משלי', body: '' }];
  const nextLine = r.sentThisMonth ? 'החודש כבר נשלחה תזכורת. הבאה בחודש הבא'
    : r.next.passed ? 'המועד של החודש עבר. התזכורת תצא בדקות הקרובות'
      : `הבאה: ${r.next.day}.${r.next.month} ב-${r.next.hour}:00`;

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <b style={{ fontSize: 'var(--fs-sm)' }}>🔔 תזכורת למי שלא שילם</b>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: 2 }}>פעם בחודש, רק למי שלא סימן "שילמתי". מי שסימן וממתין לאישור לא יקבל. לחיצה על ההתראה פותחת את הביט</div>
        </div>
        <button type="button" role="switch" aria-checked={r.enabled} aria-label="תזכורת אוטומטית" onClick={() => save({ enabled: !r.enabled })} style={{
          width: 46, height: 28, borderRadius: 99, border: 'none', cursor: 'pointer', flex: 'none', position: 'relative',
          background: r.enabled ? '#22c55e' : 'var(--surface-3, #d1d5db)'
        }}>
          <span style={{ position: 'absolute', top: 3, insetInlineStart: r.enabled ? 21 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'inset-inline-start .15s' }} />
        </button>
      </div>
      {r.enabled && (
        <>
          <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--text-3, #5f6670)', margin: '10px 0 5px' }}>מתי</div>
          <div role="radiogroup" aria-label="כמה ימים לפני סוף החודש" style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {r.days.map((d) => <button key={d} type="button" role="radio" aria-checked={r.daysBefore === d} style={chip(r.daysBefore === d)} onClick={() => save({ daysBefore: d })}>{DAY_LABEL[d] || `${d} ימים לפני`}</button>)}
          </div>
          <div role="radiogroup" aria-label="שעה" style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 5 }}>
            {r.hours.map((h) => <button key={h} type="button" role="radio" aria-checked={r.hour === h} style={chip(r.hour === h)} onClick={() => save({ hour: h })}>{h}:00</button>)}
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', fontWeight: 700, color: 'var(--text-3, #5f6670)', margin: '10px 0 2px' }}>הטקסט</div>
          <div role="radiogroup" aria-label="טקסט התזכורת">
            {opts.map((o) => {
              const on = r.text === o.key;
              return (
                <button key={o.key} type="button" role="radio" aria-checked={on} onClick={() => save({ text: o.key })} style={{
                  ...chip(on), display: 'block', width: '100%', textAlign: 'right', marginTop: 5, padding: '0.5rem 0.65rem', fontSize: 'var(--fs-sm)'
                }}>
                  <b>{o.title}</b>
                  {o.body && <span style={{ display: 'block', fontWeight: 500, fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{o.body}</span>}
                </button>
              );
            })}
          </div>
          {r.text === 'custom' && (
            <div style={{ marginTop: 6 }}>
              <input value={custom.customTitle} maxLength={60} placeholder="כותרת" aria-label="כותרת התזכורת" onChange={(e) => setCustom({ ...custom, customTitle: e.target.value })} onBlur={() => save({ customTitle: custom.customTitle })} style={{ ...inputStyle, fontSize: 'var(--fs-sm)' }} />
              <input value={custom.customBody} maxLength={160} placeholder="הטקסט" aria-label="טקסט התזכורת" onChange={(e) => setCustom({ ...custom, customBody: e.target.value })} onBlur={() => save({ customBody: custom.customBody })} style={{ ...inputStyle, fontSize: 'var(--fs-sm)', marginTop: 6 }} />
            </div>
          )}
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: 8 }}>{nextLine} · {r.unpaid ? `${r.unpaid} עוד לא שילמו` : 'כולם כבר שילמו 🎉'}</div>
        </>
      )}
      <button type="button" disabled={busy || !r.unpaid} onClick={sendNow} style={{ ...primaryBtn, background: BIT, opacity: busy || !r.unpaid ? 0.55 : 1 }}>
        {busy ? 'שולח...' : r.unpaid ? `📣 לשלוח עכשיו ל-${r.unpaid} שלא שילמו` : 'כולם כבר שילמו 🎉'}
      </button>
    </div>
  );
}
