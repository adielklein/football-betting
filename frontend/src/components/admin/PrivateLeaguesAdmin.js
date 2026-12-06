import React, { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../../config';
import { toast } from '../../services/toast';
import { LeagueBadge, InviteShare, Sheet } from '../player/LeagueSheets';
import { LeagueTab } from '../player/ManageView';
import { PaymentsPanel } from '../player/Payments';

// 🏟️ ליגות פרטיות - למנהל הראשי: כל הליגות (חברים, מנהלים, שבוע אחרון),
// פתיחת ליגה, מינוי מנהל וצירוף שחקן, השהיה, ומי רשאי לפתוח ליגות.
const json = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'הפעולה נכשלה'); return j; };
const send = (url, method, body) => fetch(`${API_URL}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(json);

const card = { background: 'var(--surface, #fff)', borderRadius: 14, padding: '0.85rem', marginBottom: '0.75rem', border: '1px solid var(--border, rgba(0,0,0,0.06))' };
const btn = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', borderRadius: 10, padding: '0.4rem 0.7rem', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit' };
const input = { padding: '0.5rem 0.65rem', borderRadius: 10, border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', fontSize: 'var(--fs-sm)', fontFamily: 'inherit' };
const MODES = [['off', 'כבוי', 'רק המנהל הראשי'], ['selected', 'משתמשים מסוימים', 'רק מי שסימנת למטה'], ['all', 'כולם', 'כל שחקן']];

function CreationSettings({ users }) {
  const [s, setS] = useState(null);
  const [pick, setPick] = useState('');
  const load = useCallback(() => fetch(`${API_URL}/private-leagues/settings/creation`).then(json).then(setS).catch((e) => toast.error(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!s) return null;
  const save = async (patch) => {
    try { const x = await send('/private-leagues/settings/creation', 'PATCH', patch); setS((p) => ({ ...p, ...x })); toast.success('נשמר'); } catch (e) { toast.error(e.message); }
  };
  const setCreator = async (userId, allow) => {
    try { await send(`/private-leagues/creators/${userId}`, 'PATCH', { allow }); load(); } catch (e) { toast.error(e.message); }
  };
  const players = users.filter((u) => u.role === 'player');
  const creatorIds = new Set((s.creators || []).map((c) => String(c._id)));
  return (
    <div style={card}>
      <strong style={{ fontSize: 'var(--fs-md)' }}>🔑 מי רשאי לפתוח ליגה</strong>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', margin: '2px 0 8px' }}>מי שפותח ליגה הופך למנהל שלה, עם אותן הרשאות של מנהל זוטר</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {MODES.map(([k, label, sub]) => (
          <button key={k} type="button" onClick={() => save({ mode: k })} aria-pressed={s.mode === k} style={{
            ...btn, flex: 1, padding: '0.5rem 0.3rem', textAlign: 'center',
            background: s.mode === k ? 'var(--theme-primary, #a50044)' : btn.background, color: s.mode === k ? '#fff' : btn.color, borderColor: s.mode === k ? 'transparent' : btn.borderColor
          }}>
            <div style={{ fontSize: 'var(--fs-sm)' }}>{label}</div>
            <div style={{ fontWeight: 500, opacity: 0.85 }}>{sub}</div>
          </button>
        ))}
      </div>

      {s.mode === 'selected' && (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(s.creators || []).map((c) => (
              <span key={c._id} style={{ ...btn, display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'default' }}>
                {c.name}
                <button type="button" aria-label={`להסיר את ${c.name}`} onClick={() => setCreator(c._id, false)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}>✕</button>
              </span>
            ))}
            {!(s.creators || []).length && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>עוד לא סימנת אף אחד</span>}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <select value={pick} onChange={(e) => setPick(e.target.value)} style={{ ...input, flex: 1 }} aria-label="בחירת שחקן">
              <option value="">בחירת שחקן...</option>
              {players.filter((u) => !creatorIds.has(String(u._id))).map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}
            </select>
            <button type="button" style={btn} disabled={!pick} onClick={() => { setCreator(pick, true); setPick(''); }}>להוסיף</button>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginTop: 12 }}>
        {[['maxPerCreator', 'ליגות לשחקן'], ['maxMembers', 'חברים בליגה'], ['maxLeagues', 'ליגות במערכת'], ['idleDays', 'השהיה אחרי ימים בלי פעילות']].map(([k, label]) => (
          <label key={k} style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>
            {label}
            <input type="number" defaultValue={s[k]} onBlur={(e) => Number(e.target.value) !== s[k] && save({ [k]: Number(e.target.value) })} style={{ ...input, width: '100%', marginTop: 3 }} />
          </label>
        ))}
      </div>
    </div>
  );
}

function DeletionSettings() {
  const [s, setS] = useState(null);
  useEffect(() => { fetch(`${API_URL}/private-leagues/settings/deletion`).then(json).then(setS).catch(() => {}); }, []);
  if (!s) return null;
  const save = async (patch) => {
    try { setS(await send('/private-leagues/settings/deletion', 'PATCH', patch)); toast.success('נשמר'); } catch (e) { toast.error(e.message); }
  };
  return (
    <div style={card}>
      <strong style={{ fontSize: 'var(--fs-md)' }}>🗑️ מחיקת ליגות</strong>
      <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', margin: '2px 0 8px' }}>ליגה שנמחקה נעלמת מיד לכולם, ונשמרת לשחזור לפני מחיקה סופית</div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.4rem 0', cursor: 'pointer' }}>
        <span style={{ flex: 1 }}>
          <b style={{ fontSize: 'var(--fs-sm)' }}>מחיקה סופית רק באישור שלי</b>
          <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>ליגה שנמחקה לא תימחק סופית אף פעם בלי שתאשר כאן</span>
        </span>
        <input type="checkbox" checked={!!s.requireApproval} onChange={(e) => save({ requireApproval: e.target.checked })} style={{ width: 22, height: 22 }} />
      </label>
      {!s.requireApproval && (
        <label style={{ fontSize: 'var(--fs-xs)', fontWeight: 700 }}>
          תקופת חסד (ימים)
          <input type="number" min={1} max={365} defaultValue={s.graceDays} onBlur={(e) => Number(e.target.value) !== s.graceDays && save({ graceDays: Number(e.target.value) })} style={{ ...input, width: '100%', marginTop: 3 }} />
        </label>
      )}
    </div>
  );
}

function LeagueRow({ lg, users, reload }) {
  const [panel, setPanel] = useState(null); // 'appoint' | 'invite'
  const [editing, setEditing] = useState(false);
  const [pick, setPick] = useState('');
  const [role, setRole] = useState('manager');
  const deleted = !!lg.deletedAt;
  const call = async (url, method, body, ok) => {
    try { await send(url, method, body); if (ok) toast.success(ok); reload(); } catch (e) { toast.error(e.message); }
  };
  const askName = (text) => window.prompt(`${text}\nלאישור מקלידים את שם הליגה: ${lg.name}`);
  const softDelete = () => { const t = askName(`למחוק את "${lg.name}"? היא תיעלם לכל החברים ותישמר לשחזור.`); if (t !== null) call(`/private-leagues/${lg._id}`, 'DELETE', { confirmName: t }, 'הליגה נמחקה (אפשר לשחזר)'); };
  const purgeNow = () => { const t = askName('מחיקה סופית - בלי דרך חזרה.'); if (t !== null) call(`/private-leagues/${lg._id}/purge`, 'DELETE', { confirmName: t }, 'הליגה נמחקה סופית'); };
  const add = () => call(`/private-leagues/${lg._id}/members/${pick}`, 'PUT', { role }, role === 'manager' ? 'מונה מנהל' : 'צורף לליגה').then(() => { setPick(''); setPanel(null); });
  const toggle = (k) => setPanel((p) => (p === k ? null : k));
  const action = (on) => ({ ...btn, flex: '1 1 auto', padding: '0.5rem 0.4rem', fontSize: 'var(--fs-xs)', background: on ? 'var(--surface-3, #e5e7eb)' : btn.background });

  return (
    <div style={{ ...card, borderInlineStart: `6px solid ${deleted ? '#9ca3af' : lg.color}`, opacity: deleted || !lg.active ? 0.85 : 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <LeagueBadge league={lg} size={48} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 'var(--fs-md)' }}>{lg.name}</b>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', marginTop: 2 }}>
            👥 {lg.members} חברים · {lg.managers.length ? `🛠 ${lg.managers.map((m) => m.name).join(', ')}` : lg.isMain ? '🛠 בניהול שלך' : '⚠️ עוד אין מנהל'}
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)' }}>
            {lg.lastWeek ? `${lg.lastWeek.active ? '🟢' : '📅'} ${lg.lastWeek.name}` : 'עוד אין שבועות'}
          </div>
        </div>
        <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, borderRadius: 999, padding: '2px 9px', whiteSpace: 'nowrap',
          color: deleted ? '#b3261e' : lg.active ? '#15803d' : '#b45309', border: `1.5px solid ${deleted ? '#b3261e' : lg.active ? '#15803d' : '#b45309'}` }}>
          {deleted ? 'נמחקה' : lg.isMain ? 'הראשית' : lg.active ? 'פעילה' : 'מושהית'}
        </span>
      </div>

      {deleted ? (
        <>
          <div style={{ fontSize: 'var(--fs-xs)', color: '#b3261e', marginTop: 8, fontWeight: 700 }}>
            {lg.purgeAt ? `תימחק סופית ב-${new Date(lg.purgeAt).toLocaleDateString('he-IL')}` : 'לא תימחק סופית בלי אישור שלך'}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            <button type="button" style={action()} onClick={() => call(`/private-leagues/${lg._id}/restore`, 'POST', null, 'הליגה שוחזרה')}>♻️ לשחזר</button>
            <button type="button" style={action()} onClick={() => call(`/private-leagues/${lg._id}/purge`, 'PATCH', { days: 30 }, 'נדחה ב-30 יום')}>⏳ עוד 30 יום</button>
            {lg.purgeAt && <button type="button" style={action()} onClick={() => call(`/private-leagues/${lg._id}/purge`, 'PATCH', { never: true }, 'לא תימחק בלי אישורך')}>✋ רק באישור שלי</button>}
            <button type="button" style={{ ...action(), color: '#b3261e' }} onClick={purgeNow}>🗑️ מחיקה סופית עכשיו</button>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            <button type="button" style={action()} onClick={() => setEditing(true)}>✏️ עריכה</button>
            <button type="button" style={action(panel === 'appoint')} onClick={() => toggle('appoint')} aria-expanded={panel === 'appoint'}>👤 מינוי מנהל / צירוף</button>
            <button type="button" style={action(panel === 'pay')} onClick={() => toggle('pay')} aria-expanded={panel === 'pay'}>💳 תשלום</button>
            {!lg.isMain && <button type="button" style={action(panel === 'invite')} onClick={() => toggle('invite')} aria-expanded={panel === 'invite'}>🔗 הזמנה</button>}
            {!lg.isMain && <button type="button" style={action()} onClick={() => call(`/private-leagues/${lg._id}`, 'PATCH', { active: !lg.active }, lg.active ? 'הליגה הושהתה' : 'הליגה פעילה שוב')}>{lg.active ? '⏸️ השהיה' : '▶️ הפעלה'}</button>}
            {!lg.isMain && <button type="button" style={{ ...action(), color: '#b3261e' }} onClick={softDelete}>🗑️ מחיקה</button>}
          </div>
          {panel === 'appoint' && (
            <div style={{ marginTop: 8, background: 'var(--surface-2, #f8f9fc)', borderRadius: 12, padding: '0.6rem' }}>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', marginBottom: 6 }}>שחקן קיים - ימונה למנהל הליגה, או יצורף אליה כשחקן</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <select value={pick} onChange={(e) => setPick(e.target.value)} style={{ ...input, flex: 1, minWidth: 140 }} aria-label="בחירת שחקן">
                  <option value="">בחירת שחקן...</option>
                  {users.filter((u) => u.role === 'player').map((u) => <option key={u._id} value={u._id}>{u.name}{u.username ? ` (${u.username})` : ''}</option>)}
                </select>
                <select value={role} onChange={(e) => setRole(e.target.value)} style={input} aria-label="תפקיד">
                  <option value="manager">🛠 מנהל</option>
                  <option value="player">⚽ שחקן</option>
                </select>
                <button type="button" style={{ ...btn, background: 'var(--theme-primary, #a50044)', color: '#fff', borderColor: 'transparent' }} disabled={!pick} onClick={add}>אישור</button>
              </div>
            </div>
          )}
          {panel === 'invite' && <InviteShare league={lg} />}
          {panel === 'pay' && <div style={{ marginTop: 8 }}><PaymentsPanel league={lg} /></div>}
          {editing && (
            <Sheet title={`✏️ ${lg.name}`} sub="שם, תמונה, הזמנה ו-McCannkey" onClose={() => { setEditing(false); reload(); }}>
              <div style={{ marginTop: '0.6rem' }}><LeagueTab league={lg} hideDelete /></div>
            </Sheet>
          )}
        </>
      )}
    </div>
  );
}

export default function PrivateLeaguesAdmin({ onBack }) {
  const [leagues, setLeagues] = useState(null);
  const [users, setUsers] = useState([]);
  const [name, setName] = useState('');
  const load = useCallback(() => fetch(`${API_URL}/private-leagues`).then(json).then((l) => { setLeagues(l); window.dispatchEvent(new Event('private-leagues-changed')); }).catch((e) => toast.error(e.message)), []);
  useEffect(() => {
    load();
    // כל השחקנים (לא רק של הליגה שנבחרה) - כדי למנות מכל המערכת
    fetch(`${API_URL}/auth/users`, { headers: { 'X-League': '' } }).then((r) => r.json()).then((u) => setUsers(Array.isArray(u) ? u : [])).catch(() => {});
  }, [load]);
  const create = async () => {
    try { await send('/private-leagues', 'POST', { name }); setName(''); toast.success('הליגה נפתחה. עכשיו ממנים לה מנהל'); load(); } catch (e) { toast.error(e.message); }
  };
  const live = (leagues || []).filter((l) => !l.deletedAt);
  const gone = (leagues || []).filter((l) => l.deletedAt);
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.6rem' }}>
        {onBack && <button type="button" style={{ ...btn, fontSize: 'var(--fs-sm)' }} onClick={onBack}>→ חזרה</button>}
        <h2 style={{ margin: 0 }}>🏟️ ניהול הליגות</h2>
      </div>
      <div style={card}>
        <strong style={{ fontSize: 'var(--fs-md)' }}>➕ ליגה חדשה</strong>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #6b7280)', margin: '2px 0 6px' }}>אחרי הפתיחה ממנים לה מנהל, והוא מזמין את החברים בקישור</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="שם הליגה" maxLength={40} style={{ ...input, flex: 1 }} aria-label="שם הליגה" />
          <button type="button" style={{ ...btn, background: 'var(--theme-primary, #a50044)', color: '#fff', borderColor: 'transparent' }} disabled={name.trim().length < 2} onClick={create}>לפתוח</button>
        </div>
      </div>
      {leagues === null && <div style={{ textAlign: 'center', color: 'var(--text-3, #6b7280)' }}>טוען...</div>}
      {live.map((lg) => <LeagueRow key={lg._id} lg={lg} users={users} reload={load} />)}
      {gone.length > 0 && <h3 style={{ margin: '1rem 0 0.5rem', fontSize: 'var(--fs-md)' }}>🗑️ ליגות שנמחקו</h3>}
      {gone.map((lg) => <LeagueRow key={lg._id} lg={lg} users={users} reload={load} />)}
      <h3 style={{ margin: '1.2rem 0 0.5rem', fontSize: 'var(--fs-md)' }}>⚙️ הגדרות</h3>
      <CreationSettings users={users} />
      <DeletionSettings />
    </div>
  );
}
