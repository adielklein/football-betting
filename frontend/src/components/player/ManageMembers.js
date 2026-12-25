import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL } from '../../config';
import { toast } from '../../services/toast';
import { SkeletonRows } from '../Skeleton';
import { InviteShare, Sheet, primaryBtn } from './LeagueSheets';

// 👥 חברי הליגה במסך הניהול: מי בליגה, מי משחק החודש ומי שילם - ברשימה אחת.
// עמודת התשלום קיימת רק בליגה שיש בה קישור תשלום (מגדירים בהגדרות).

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const card = { background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.05)' };
const muted = { fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' };
const soft = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', borderRadius: 12, padding: '0.45rem 0.75rem', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit' };
const json = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'הפעולה נכשלה'); return j; };
const send = (url, method, body) => fetch(`${API_URL}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(json);

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const shift = (key, by) => { const [y, m] = key.split('-').map(Number); return keyOf(new Date(y, m - 1 + by, 1)); };
// החודש והעונה כמו שההחרגות נשמרות (עונה מתחילה ביולי)
const partsOf = (key) => {
  const [y, month] = key.split('-').map(Number);
  const from = month >= 7 ? y : y - 1;
  return { year: y, month, season: `${from}-${String(from + 1).slice(2)}` };
};

const PAY = {
  paid: { label: '✓ שולם', bg: 'var(--good-bg, #ecfdf5)', fg: 'var(--good-fg, #1a6b35)' },
  none: { label: 'לא שולם', bg: 'var(--warn-bg, #fffbeb)', fg: 'var(--warn-fg, #8a4b06)' }
};
const ORDER = { pending: 0, none: 1, paid: 2 };
const PLAY_W = 52;
const MORE_W = 30;

export default function ManageMembers({ league, onTab }) {
  const [month, setMonth] = useState(() => keyOf(new Date()));
  const [current, setCurrent] = useState(() => keyOf(new Date()));
  const [data, setData] = useState(null); // { members, excluded, pay }
  const [lg, setLg] = useState(null);
  const [menu, setMenu] = useState(null);
  const [invite, setInvite] = useState(false);
  const last = useRef(0);

  // רק התשובה לחודש האחרון שנבחר נכנסת למסך
  const load = useCallback(async () => {
    const id = ++last.current;
    const p = partsOf(month);
    try {
      const [members, ex, pay] = await Promise.all([
        fetch(`${API_URL}/private-leagues/${league._id}/members`).then(json),
        fetch(`${API_URL}/exclusions?month=${p.month}&season=${p.season}`).then(json),
        fetch(`${API_URL}/payments/league/${league._id}?month=${month}`).then(json)
      ]);
      if (id !== last.current) return;
      if (pay.current) setCurrent(pay.current);
      setData({
        members: (Array.isArray(members) ? members : []).filter((m) => m.active),
        excluded: new Set((Array.isArray(ex) ? ex : []).map(String)),
        pay: pay.link ? new Map((pay.rows || []).map((r) => [String(r.userId), r])) : null
      });
    } catch (e) {
      if (id === last.current) { setData((d) => d || { error: true }); toast.error(e.message); }
    }
  }, [league._id, month]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { fetch(`${API_URL}/private-leagues/${league._id}`).then(json).then(setLg).catch(() => {}); }, [league._id]);

  const { year, month: mNum, season } = partsOf(month);
  const go = (by) => { setData(null); setMonth((m) => shift(m, by)); };

  const toggleMonth = async (userId, play) => {
    try {
      await send('/exclusions', play ? 'DELETE' : 'POST', { userId, month: mNum, season });
      setData((d) => { const ex = new Set(d.excluded); if (play) ex.delete(String(userId)); else ex.add(String(userId)); return { ...d, excluded: ex }; });
    } catch (e) { toast.error(e.message); }
  };
  const setPaid = async (m, status) => {
    setMenu(null);
    try {
      await send(`/payments/league/${league._id}/${m.userId}`, 'PUT', { status, month });
      setData((d) => { const pay = new Map(d.pay); pay.set(String(m.userId), { ...pay.get(String(m.userId)), status }); return { ...d, pay }; });
      toast.success(status === 'paid' ? `${m.name}: התשלום נרשם` : `${m.name}: התשלום בוטל`);
    } catch (e) { toast.error(e.message); }
  };
  const remove = async (m) => {
    if (!window.confirm(`להוציא את ${m.name} מהליגה? ההיסטוריה נשמרת`)) return;
    setMenu(null);
    try { await send(`/private-leagues/${league._id}/members/${m.userId}`, 'DELETE'); toast.success('הוצא מהליגה'); load(); } catch (e) { toast.error(e.message); }
  };

  const pay = data?.pay;
  const statusOf = (m) => pay?.get(String(m.userId))?.status;
  const rows = data?.members ? (pay ? [...data.members].sort((a, b) => (ORDER[statusOf(a)] ?? 3) - (ORDER[statusOf(b)] ?? 3) || a.name.localeCompare(b.name, 'he')) : data.members) : [];
  const paidN = pay ? [...pay.values()].filter((r) => r.status === 'paid').length : 0;
  const closed = lg && lg.inviteOpen === false;
  const arrow = { ...soft, padding: 0, width: 38, height: 38, fontSize: 18 };

  return (
    <div>
      <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 10 }} data-tour="manage-invite">
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 'var(--fs-sm)', display: 'block' }}>🔗 להזמין לליגה</b>
          <span style={muted}>{closed ? 'ההצטרפות סגורה כרגע' : 'שולחים קישור, ומצטרפים לבד'}</span>
        </span>
        {closed
          ? <button type="button" style={soft} onClick={() => onTab('settings:details')}>לפתיחה</button>
          : <button type="button" style={{ ...primaryBtn, width: 'auto', marginTop: 0, padding: '0.6rem 1.1rem' }} disabled={!lg} onClick={() => setInvite(true)}>שיתוף</button>}
      </div>

      <div style={card} data-tour="manage-members">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <button type="button" aria-label="החודש הקודם" style={arrow} onClick={() => go(-1)}>›</button>
          <span style={{ flex: 1, textAlign: 'center' }} aria-live="polite">
            <b style={{ fontSize: 'var(--fs-md)', display: 'block' }}>{MONTHS[mNum - 1]} {year}</b>
            {pay && <span style={muted}>{paidN} מתוך {pay.size} שילמו</span>}
          </span>
          <button type="button" aria-label="החודש הבא" style={{ ...arrow, opacity: month >= current ? 0.35 : 1 }} disabled={month >= current} onClick={() => go(1)}>‹</button>
        </div>

        {data === null && <SkeletonRows rows={5} label="טוען את החברים..." />}
        {data?.error && <div style={{ textAlign: 'center', ...muted }}>לא הצלחתי לטעון את החברים. <button type="button" style={soft} onClick={load}>לנסות שוב</button></div>}
        {rows.length > 0 && (
          <div aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 6, ...muted }}>
            <span style={{ flex: 1 }} />
            <span style={{ width: PLAY_W + 10, textAlign: 'center' }}>משחק החודש</span>
            <span style={{ width: MORE_W }} />
          </div>
        )}
        {rows.map((m) => {
          const plays = !data.excluded.has(String(m.userId));
          const st = statusOf(m);
          return (
            <div key={m.userId} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0.45rem 0', borderTop: '1px solid var(--border, #eceef1)' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 'var(--fs-sm)', display: 'block', overflowWrap: 'anywhere' }}>{m.name}</b>
                {(m.role === 'manager' || st === 'pending') && <span style={muted}>{[m.role === 'manager' && '🛠 ניהול', st === 'pending' && 'סימון "שילמתי"'].filter(Boolean).join(' · ')}</span>}
              </span>
              {st === 'pending' && <button type="button" aria-label={`לאשר את התשלום של ${m.name}`} onClick={() => setPaid(m, 'paid')} style={{ ...soft, background: '#177a7f', color: '#fff', borderColor: 'transparent', padding: '0.4rem 0.8rem', fontSize: 'var(--fs-xs)' }}>לאשר</button>}
              {PAY[st] && <button type="button" aria-label={`${m.name}: ${PAY[st].label}`} onClick={() => setMenu(m)} style={{ border: 'none', borderRadius: 999, padding: '0.35rem 0.65rem', background: PAY[st].bg, color: PAY[st].fg, fontSize: 'var(--fs-xs)', fontWeight: 700, whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: 'inherit' }}>{PAY[st].label}</button>}
              <button type="button" role="switch" aria-checked={plays} aria-label={`${m.name} משחק ב${MONTHS[mNum - 1]}`} onClick={() => toggleMonth(m.userId, !plays)} style={{ width: PLAY_W + 10, height: 40, border: 'none', background: 'none', cursor: 'pointer', flex: 'none', display: 'grid', placeItems: 'center', padding: 0 }}>
                <span style={{ width: 44, height: 26, borderRadius: 99, position: 'relative', background: plays ? '#22c55e' : 'var(--border-2, #c4c9d1)', transition: 'background .15s' }}>
                  <span style={{ position: 'absolute', top: 3, insetInlineStart: plays ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'inset-inline-start .15s' }} />
                </span>
              </button>
              {st || m.role !== 'manager'
                ? <button type="button" aria-label={`עוד פעולות: ${m.name}`} onClick={() => setMenu(m)} style={{ width: MORE_W, height: 40, border: 'none', background: 'none', color: 'var(--text-3, #5f6670)', fontSize: 20, cursor: 'pointer', padding: 0, flex: 'none' }}>⋮</button>
                : <span style={{ width: MORE_W, flex: 'none' }} />}
            </div>
          );
        })}
        {data?.members && !rows.length && <div style={muted}>עוד אין חברים. שולחים את קישור ההזמנה מלמעלה</div>}
        {rows.length > 0 && <div style={{ ...muted, marginTop: 8 }}>מי שהמתג שלו כבוי לא נספר בטבלה של החודש{pay ? '. המתג לא משנה את התשלום' : ''}</div>}
      </div>

      {invite && lg && <Sheet title="🔗 הזמנה לליגה" onClose={() => setInvite(false)}><InviteShare league={lg} /></Sheet>}
      {menu && (
        <Sheet title={menu.name} sub={statusOf(menu) ? `${MONTHS[mNum - 1]}: ${{ paid: 'שולם', pending: 'מחכה לאישור', none: 'לא שולם' }[statusOf(menu)]}` : null} onClose={() => setMenu(null)}>
          <div style={{ display: 'grid', gap: 8, marginTop: '0.8rem' }}>
            {statusOf(menu) && statusOf(menu) !== 'paid' && <button type="button" style={{ ...soft, padding: '0.8rem' }} onClick={() => setPaid(menu, 'paid')}>✅ {statusOf(menu) === 'pending' ? 'לאשר את התשלום' : 'סימון כשולם'}</button>}
            {['paid', 'pending'].includes(statusOf(menu)) && <button type="button" style={{ ...soft, padding: '0.8rem' }} onClick={() => setPaid(menu, 'none')}>↩️ {statusOf(menu) === 'paid' ? 'ביטול התשלום' : 'התשלום לא הגיע'}</button>}
            {menu.role !== 'manager' && <button type="button" style={{ ...soft, padding: '0.8rem', color: 'var(--bad-fg, #b3261e)' }} onClick={() => remove(menu)}>✕ הוצאה מהליגה</button>}
          </div>
        </Sheet>
      )}
    </div>
  );
}
