import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../services/backClose';
import { RulesCard, ExtraTimeRule } from './LeagueRules';
import { useWeekRules } from './Boost';
import ExtraTimeManage from '../ExtraTimeManage';
import { SentPushList, ManagerAlertSettings } from '../ManagerPush';
import { API_URL } from '../../config';
import { api } from '../../services/api';
import { getHebrewNameByEnglish } from '../../utils/teamLogos';
import TeamLogo from '../TeamLogo';
import GoliSprite from '../GoliSprite';
import { toast } from '../../services/toast';
import { LeagueBadge, InviteShare, primaryBtn, inputStyle, Sheet } from './LeagueSheets';
import { setLeague } from '../../services/leagueStore';
import Walkthrough from '../Walkthrough';
import LeagueMultiPicker from './LeagueMultiPicker';
import { groupLeagues } from '../../utils/leagueGroups';
import { resizeImage } from '../../services/imageResize';
import { PaymentsPanel } from './Payments';
import { isViewingAs } from '../../services/viewAs';
import ManageStatus from './ManageStatus';
import ManageMembers from './ManageMembers';

// 🛠 ניהול הליגה - למנהל הזוטר, בתוך האפליקציה הרגילה ובאותו עיצוב.
// ארבע לשוניות: מצב, שבועות (אשף שבוע חדש, משחקים, הפעלה), חברים (ManageMembers:
// הזמנה, משתתפי החודש ותשלומים) והגדרות - כל מה שמגדירים פעם אחת, כרשימה
// שכל שורה בה פותחת מסך קטן. אין כאן איפוס סיסמאות או יומן פעילות - אלה של
// המנהל הראשי.

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const seasonOf = (d) => (d.getMonth() >= 6 ? `${d.getFullYear()}-${String(d.getFullYear() + 1).slice(2)}` : `${d.getFullYear() - 1}-${String(d.getFullYear()).slice(2)}`);
const json = async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'הפעולה נכשלה'); return j; };
// הודעה אחרי הפעלת שבוע: כמה חברים קיבלו את ההתראה
export const activatedMsg = (r) => {
  const n = r && r.notificationResult && r.notificationResult.success ? r.notificationResult.users : null;
  if (n == null) return '🚀 השבוע נפתח להימורים!';
  if (n === 0) return '🚀 השבוע נפתח! (אף אחד בליגה עוד לא הפעיל התראות)';
  return `🚀 השבוע נפתח! ההתראה נשלחה ל-${n === 1 ? 'חבר אחד' : `${n} חברים`}`;
};
const send = (url, method, body) => fetch(`${API_URL}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(json);

const card = { background: 'var(--surface, #fff)', borderRadius: 16, padding: '0.85rem', marginBottom: '0.7rem', boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 4px 16px rgba(0,0,0,0.05)' };
const soft = { border: '1.5px solid var(--border, #e5e7eb)', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #23272f)', borderRadius: 12, padding: '0.55rem 0.8rem', fontWeight: 700, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit' };

// גולי מסביר מה עושים כאן
function GoliTip({ mood = 'idle', children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '0.6rem' }}>
      <GoliSprite mood={mood} size={46} talk={false} />
      <div style={{ background: 'var(--surface, #fff)', borderRadius: 14, padding: '0.5rem 0.75rem', fontSize: 'var(--fs-sm)', fontWeight: 700, boxShadow: '0 2px 10px rgba(0,0,0,0.08)', flex: 1 }}>{children}</div>
    </div>
  );
}

function Toggle({ on, onChange, label, sub }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.55rem 0', cursor: 'pointer' }}>
      <span style={{ flex: 1 }}>
        <b style={{ fontSize: 'var(--fs-sm)' }}>{label}</b>
        {sub && <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{sub}</span>}
      </span>
      <input type="checkbox" checked={!!on} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, height: 22, accentColor: 'var(--theme-primary, #a50044)' }} />
    </label>
  );
}

// ── לשונית שבוע ────────────────────────────────────────────────────
function statusOf(w) {
  if (w.active && !w.locked) return { label: 'פתוח להימורים', color: '#16a34a' };
  if (w.active && w.locked) return { label: 'ננעל', color: '#6b7280' };
  return { label: 'טיוטה', color: '#d97706' };
}

function WeeksTab({ league, active }) {
  const [weeks, setWeeks] = useState(null);
  const [open, setOpen] = useState(null); // שבוע פתוח
  const [wizard, setWizard] = useState(false);
  const load = useCallback(() => fetch(`${API_URL}/weeks`).then((r) => r.json()).then((w) => {
    const list = Array.isArray(w) ? w.slice().reverse() : [];
    setWeeks(list);
    return list;
  }).catch(() => { setWeeks([]); return null; }), []);
  useEffect(() => { load(); }, [load]);
  // גולי-בוט ביצע פעולה - הרשימה מתעדכנת
  // שבוע פתוח שנמחק - חוזרים לרשימה
  useEffect(() => {
    const onAgent = async () => {
      const list = await load();
      if (Array.isArray(list)) setOpen((cur) => (cur && !list.some((w) => w._id === cur) ? null : cur));
    };
    window.addEventListener('goli-agent-done', onAgent);
    return () => window.removeEventListener('goli-agent-done', onAgent);
  }, [load]);

  useBackClose(active && !!open && !wizard, () => { setOpen(null); load(); });

  if (wizard) return <WeekWizard active={active} onDone={(w) => { setWizard(false); load(); if (w) setOpen(w._id); }} />;
  if (open) return <WeekPanel weekId={open} onBack={() => { setOpen(null); load(); }} />;

  return (
    <div>
      <GoliTip mood="wave">{weeks && weeks.length ? 'בוחרים שבוע כדי לנהל אותו, או פותחים חדש' : `ברוכים הבאים לניהול "${league.name}"! מתחילים בשבוע ראשון`}</GoliTip>
      <button type="button" data-tour="manage-new-week" onClick={() => setWizard(true)} style={{ ...primaryBtn, marginTop: 0, marginBottom: '0.7rem' }}>➕ שבוע חדש</button>
      {weeks === null && <div style={{ textAlign: 'center', color: 'var(--text-3, #5f6670)' }}>טוען...</div>}
      {(weeks || []).map((w) => {
        const st = statusOf(w);
        return (
          <button key={w._id} type="button" onClick={() => setOpen(w._id)} style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 10, border: 'none', cursor: 'pointer', textAlign: 'right', fontFamily: 'inherit', color: 'var(--text, #23272f)' }}>
            <span style={{ flex: 1 }}>
              <b style={{ fontSize: 'var(--fs-md)' }}>{w.name}</b>
              <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{MONTHS[(w.month || 1) - 1]} · {w.season}</span>
            </span>
            <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: st.color, border: `1.5px solid ${st.color}`, borderRadius: 999, padding: '2px 9px' }}>{st.label}</span>
            <span aria-hidden="true" style={{ color: 'var(--text-3, #5f6670)' }}>‹</span>
          </button>
        );
      })}
    </div>
  );
}

// אשף שבוע חדש: 1. ליגות ותאריכים  2. בחירת משחקים  3. שם וסיכום
function WeekWizard({ onDone, active }) {
  const today = new Date();
  const [step, setStep] = useState(1);
  const [leagues, setLeagues] = useState([]);
  // הליגות של השבוע הקודם מסומנות מראש - בדרך כלל זה אותן ליגות
  const [chosen, setChosen] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem('wizard_leagues') || '[]')); } catch (e) { return new Set(); } });
  const [from, setFrom] = useState(ymd(today));
  const [to, setTo] = useState(ymd(new Date(today.getTime() + 6 * 86400000)));
  useBackClose(active, () => (step > 1 ? setStep(step - 1) : onDone(null)));
  const [fixtures, setFixtures] = useState([]);
  const [picked, setPicked] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  // משחקי הליגה הראשית שפתוחים עכשיו להימורים - אפשר למשוך אותם כמו שהם
  const [mainOpen, setMainOpen] = useState(null);
  const [fromMain, setFromMain] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/private-leagues/main-open-matches`).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j && Array.isArray(j.matches) && j.matches.length) setMainOpen(j);
    }).catch(() => {});
  }, []);

  const pullFromMain = () => {
    const list = mainOpen.matches;
    setFixtures(list);
    setPicked(new Set(list.map((f) => f.key)));
    if (list[0]?.fullDate) setFrom(ymd(new Date(list[0].fullDate)));
    if (mainOpen.weekName) setName(mainOpen.weekName);
    setFromMain(true);
    setStep(2);
  };

  useEffect(() => {
    fetch(`${API_URL}/leagues/active`).then((r) => r.json()).then((l) => {
      const list = Array.isArray(l) ? l : [];
      setLeagues(list);
      // ליגה שנבחרה פעם ונמחקה מאז - לא נשארת מסומנת
      setChosen((c) => new Set([...c].filter((id) => list.some((x) => x._id === id))));
    }).catch(() => setLeagues([]));
  }, []);

  const loadFixtures = async () => {
    setLoading(true); setFixtures([]); setPicked(new Set());
    const out = [];
    for (const lg of leagues.filter((l) => chosen.has(l._id))) {
      try {
        const data = await api.getUpcomingFixtures({ leagueId: lg._id, includeOdds: true, fromDate: from, toDate: to });
        for (const f of data.fixtures || []) {
          out.push({
            ...f, key: `${lg._id}:${f.apiId || f.team1En + f.date}`, leagueId: lg._id, leagueName: lg.name, provider: data.provider || null,
            team1: f.team1He || getHebrewNameByEnglish(f.team1En), team2: f.team2He || getHebrewNameByEnglish(f.team2En)
          });
        }
      } catch (e) { /* ליגה שנכשלה - ממשיכים עם השאר */ }
    }
    setFixtures(out);
    setFromMain(false);
    setLoading(false);
    setStep(2);
  };

  const create = async () => {
    setBusy(true);
    try {
      const first = fixtures.filter((f) => picked.has(f.key)).sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
      const d = new Date(from);
      const week = await send('/weeks', 'POST', { name: name.trim() || `סופ"ש ${d.getDate()}.${d.getMonth() + 1}`, month: d.getMonth() + 1, season: seasonOf(d) });
      const chosenFx = fixtures.filter((f) => picked.has(f.key));
      await api.bulkCreateMatches({
        weekId: week._id,
        matches: chosenFx.map((f) => ({
          team1: f.team1, team2: f.team2, date: f.date, time: f.time, externalId: f.apiId || f.externalId || null, externalProvider: f.provider || f.externalProvider || null, round: f.round || null,
          leagueId: f.leagueId, team1LogoUrl: f.team1LogoUrl, team2LogoUrl: f.team2LogoUrl, team1ExternalId: f.team1ExternalId, team2ExternalId: f.team2ExternalId,
          team1Color: f.team1Color || null, team2Color: f.team2Color || null,
          ...(f.odds && f.odds.homeWin ? { odds: { homeWin: f.odds.homeWin, draw: f.odds.draw, awayWin: f.odds.awayWin } } : {})
        }))
      });
      toast.success(`נוצר "${week.name}" עם ${chosenFx.length} משחקים`);
      void first;
      onDone(week);
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
    }
  };

  const steps = ['ליגות ותאריכים', 'משחקים', 'סיכום'];
  return (
    <div>
      <button type="button" onClick={() => onDone(null)} style={{ ...soft, marginBottom: '0.6rem' }}>→ חזרה</button>
      <div style={{ display: 'flex', gap: 6, marginBottom: '0.7rem' }}>
        {steps.map((s, i) => (
          <div key={s} style={{ flex: 1, textAlign: 'center', fontSize: 'var(--fs-xs)', fontWeight: 800, color: step === i + 1 ? 'var(--theme-primary, #a50044)' : 'var(--text-3, #5f6670)' }}>
            <div style={{ height: 4, borderRadius: 4, background: step >= i + 1 ? 'var(--theme-primary, #a50044)' : 'var(--surface-3, #e5e7eb)', marginBottom: 4 }} />
            {i + 1}. {s}
          </div>
        ))}
      </div>

      {step === 1 && mainOpen && (
        <button type="button" onClick={pullFromMain} style={{
          ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right',
          color: 'var(--text, #23272f)', border: '2px dashed var(--theme-primary, #a50044)'
        }}>
          <span aria-hidden="true" style={{ fontSize: 26 }}>📥</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: 'block', fontSize: 'var(--fs-sm)' }}>למשוך את המשחקים של {mainOpen.leagueName || 'הליגה הראשית'}</b>
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>
              {mainOpen.matches.length} משחקים פתוחים להימורים עכשיו{mainOpen.weekName ? ` · ${mainOpen.weekName}` : ''} · התוצאות מתעדכנות לבד
            </span>
          </span>
          <span aria-hidden="true" style={{ fontWeight: 900, color: 'var(--theme-primary, #a50044)' }}>←</span>
        </button>
      )}
      {step === 1 && (
        <div style={card}>
          <GoliTip>{mainOpen ? 'או לבחור בעצמך: מאילו ליגות, ובאילו תאריכים?' : 'מאילו ליגות לבחור משחקים, ובאילו תאריכים?'}</GoliTip>
          <LeagueMultiPicker leagues={leagues} value={chosen} onChange={(n) => { setChosen(n); try { localStorage.setItem('wizard_leagues', JSON.stringify([...n])); } catch (e) { /* כלום */ } }} />
          <div style={{ display: 'flex', gap: 8, marginTop: '0.8rem' }}>
            <label style={{ flex: 1, fontSize: 'var(--fs-xs)', fontWeight: 700 }}>מתאריך<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ ...inputStyle, marginTop: 4 }} /></label>
            <label style={{ flex: 1, fontSize: 'var(--fs-xs)', fontWeight: 700 }}>עד תאריך<input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ ...inputStyle, marginTop: 4 }} /></label>
          </div>
          <button type="button" style={primaryBtn} disabled={!chosen.size || loading} onClick={loadFixtures}>{loading ? 'מחפש משחקים...' : 'להציג משחקים ←'}</button>
        </div>
      )}

      {step === 2 && (
        <div>
          <GoliTip mood={fixtures.length ? 'idle' : 'sad'}>{fromMain ? `אלה ${fixtures.length} המשחקים הפתוחים בליגה הראשית - כולם מסומנים. אפשר להוריד מה שלא רוצים` : fixtures.length ? `מצאתי ${fixtures.length} משחקים. מסמנים את אלה שנכנסים לשבוע` : 'לא מצאתי משחקים בתאריכים האלה'}</GoliTip>
          {fixtures.map((f) => {
            const on = picked.has(f.key);
            return (
              <button key={f.key} type="button" aria-pressed={on} onClick={() => setPicked((s) => { const n = new Set(s); if (n.has(f.key)) n.delete(f.key); else n.add(f.key); return n; })}
                style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text, #23272f)', textAlign: 'right', border: on ? '2px solid var(--theme-primary, #a50044)' : '2px solid transparent', marginBottom: '0.45rem', padding: '0.6rem 0.7rem' }}>
                <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, border: '2px solid var(--theme-primary, #a50044)', background: on ? 'var(--theme-primary, #a50044)' : 'transparent', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13, flexShrink: 0 }}>{on ? '✓' : ''}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 800, fontSize: 'var(--fs-sm)' }}>
                    <TeamLogo name={f.team1} src={f.team1LogoUrl} size={18} /> {f.team1} <span style={{ color: 'var(--text-3, #5f6670)' }}>-</span> {f.team2} <TeamLogo name={f.team2} src={f.team2LogoUrl} size={18} />
                  </span>
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{f.leagueName} · {f.date} {f.time}</span>
                </span>
              </button>
            );
          })}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={{ ...soft, marginTop: '0.8rem' }} onClick={() => setStep(1)}>→</button>
            <button type="button" style={primaryBtn} disabled={!picked.size} onClick={() => setStep(3)}>{picked.size ? `המשך עם ${picked.size} משחקים ←` : 'מסמנים משחקים'}</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={card}>
          <GoliTip mood="celebrate">כמעט סיימנו! איך קוראים לשבוע?</GoliTip>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`סופ"ש ${new Date(from).getDate()}.${new Date(from).getMonth() + 1}`} style={inputStyle} maxLength={60} aria-label="שם השבוע" />
          <div style={{ fontSize: 'var(--fs-sm)', marginTop: '0.6rem', color: 'var(--text-2, #4b5563)' }}>{picked.size} משחקים · {MONTHS[new Date(from).getMonth()]} · עונה {seasonOf(new Date(from))}</div>
          <div style={{ fontSize: 'var(--fs-xs)', marginTop: 4, color: 'var(--text-3, #5f6670)' }}>השבוע נשמר כטיוטה. אפשר לבדוק אותו ואז להפעיל - וכל החברים יקבלו התראה</div>
          <button type="button" style={primaryBtn} disabled={busy} onClick={create}>{busy ? 'רגע...' : '💾 ליצור את השבוע'}</button>
        </div>
      )}
    </div>
  );
}

function WeekPanel({ weekId, onBack }) {
  const [week, setWeek] = useState(null);
  const [matches, setMatches] = useState([]);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(null); // משחק לעריכה / 'new'
  const rules = useWeekRules(weekId);
  const load = useCallback(async () => {
    const r = await fetch(`${API_URL}/weeks/${weekId}`).then(json).catch(() => null);
    if (r) { setWeek(r.week); setMatches(r.matches || []); }
  }, [weekId]);
  useEffect(() => { load(); }, [load]);
  // רובוגול ייבא משחקים / שינה את השבוע הפתוח
  useEffect(() => {
    window.addEventListener('goli-agent-done', load);
    return () => window.removeEventListener('goli-agent-done', load);
  }, [load]);

  const act = async (key, fn, ok) => {
    setBusy(key);
    try { const r = await fn(); const msg = typeof ok === 'function' ? ok(r) : ok; if (msg) toast.success(msg); await load(); } catch (e) { toast.error(e.message); }
    setBusy('');
  };
  if (!week) return <div style={{ textAlign: 'center', padding: '2rem' }}><GoliSprite mood="loading" size={60} talk={false} /></div>;
  const st = statusOf(week);
  const earliest = matches.map((m) => m.fullDate).filter(Boolean).sort()[0];
  const hasResult = (m) => m.result && m.result.team1Goals != null;

  return (
    <div>
      <button type="button" onClick={onBack} style={{ ...soft, marginBottom: '0.6rem' }}>→ כל השבועות</button>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b style={{ fontSize: 'var(--fs-lg, 1.2rem)', flex: 1 }}>{week.name}</b>
          <span style={{ fontSize: 'var(--fs-xs)', fontWeight: 800, color: st.color, border: `1.5px solid ${st.color}`, borderRadius: 999, padding: '2px 9px' }}>{st.label}</span>
        </div>
        {!week.active && (
          <>
            <GoliTip mood="wave">{matches.length ? 'הכל מוכן? מפעילים, וכל החברים יקבלו התראה שהשבוע נפתח' : 'אין עדיין משחקים בשבוע הזה'}</GoliTip>
            {matches.length > 0 && <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', textAlign: 'center', marginTop: '0.4rem' }}>🔔 כל חברי הליגה יקבלו התראה על פתיחת השבוע</div>}
            <button type="button" style={primaryBtn} disabled={!matches.length || !!busy}
              onClick={() => act('activate', () => send(`/weeks/${weekId}/activate`, 'PATCH', { lockMode: 'match', lockTime: earliest, sendNotifications: true }), activatedMsg)}>
              {busy === 'activate' ? 'רגע...' : '🚀 להפעיל את השבוע'}
            </button>
          </>
        )}
        {week.active && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: '0.6rem' }}>
            <button type="button" style={soft} disabled={!!busy} onClick={() => act('sync', () => send(`/external/sync-results/${weekId}`, 'POST', {}), 'התוצאות עודכנו')}>{busy === 'sync' ? 'רגע...' : '🔄 לעדכן תוצאות'}</button>
            <button type="button" style={soft} disabled={!!busy} onClick={() => act('calc', () => send(`/scores/calculate/${weekId}`, 'POST', {}), 'הניקוד חושב')}>{busy === 'calc' ? 'רגע...' : '🧮 לחשב ניקוד'}</button>
            <button type="button" style={soft} disabled={!!busy} onClick={() => window.confirm('לכבות את השבוע? הוא יחזור לטיוטה') && act('off', () => send(`/weeks/${weekId}/deactivate`, 'PATCH', {}), 'השבוע כובה')}>⏸️ לכבות</button>
          </div>
        )}
        {!week.active && (
          <button type="button" style={{ ...soft, marginTop: '0.5rem', color: 'var(--bad-fg, #b3261e)' }} disabled={!!busy}
            onClick={() => window.confirm(`למחוק את "${week.name}"?`) && act('del', async () => { await send(`/weeks/${weekId}`, 'DELETE'); onBack(); }, 'השבוע נמחק')}>🗑️ למחוק את השבוע</button>
        )}
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: '0.6rem' }}>התוצאות מגיעות לבד מ-365 והניקוד מחושב לבד. הכפתורים כאן רק למקרה שצריך לזרז</div>
      </div>

      {matches.map((m) => (
        <div key={m._id} style={{ ...card, padding: '0.6rem 0.75rem', marginBottom: '0.45rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 'var(--fs-sm)' }}>{m.team1} - {m.team2}</b>
            <span style={{ display: 'block', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{m.date} {m.time}{m.odds && m.odds.homeWin ? ` · יחסים ${m.odds.homeWin}/${m.odds.draw}/${m.odds.awayWin}` : ''}</span>
          </span>
          {hasResult(m) && <b dir="ltr" style={{ fontSize: 'var(--fs-md)' }}>{m.result.team1Goals}-{m.result.team2Goals}</b>}
          <button type="button" aria-label={`עריכת ${m.team1} - ${m.team2}`} style={{ ...soft, padding: '0.3rem 0.55rem' }} disabled={!!busy} onClick={() => setEditing(m)}>✏️</button>
          {!hasResult(m) && !week.active && (
            <button type="button" aria-label={`להסיר את ${m.team1} - ${m.team2}`} style={{ ...soft, padding: '0.3rem 0.55rem' }} disabled={!!busy}
              onClick={() => act('rm' + m._id, () => send(`/matches/${m._id}`, 'DELETE'), 'המשחק הוסר')}>✕</button>
          )}
          </div>
          <ExtraTimeManage match={m} rules={rules} onSaved={load} />
        </div>
      ))}
      <button type="button" style={{ ...soft, width: '100%', marginBottom: '1rem' }} onClick={() => setEditing('new')}>➕ משחק ידני (שלא מופיע ב-365)</button>

      {editing && <MatchEditor weekId={weekId} match={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}
    </div>
  );
}

// עריכת משחק / משחק ידני / תוצאה ידנית. תוצאה שנשמרת כאן - הניקוד מחושב
// מיד. (תוצאות מגיעות בדרך כלל לבד מ-365; זה למקרה שלא)
const toDM = (ymdStr) => { const [, mm, dd] = String(ymdStr || '').split('-'); return dd && mm ? `${dd}.${mm}` : ''; };
const toYMD = (dm) => {
  const [dd, mm] = String(dm || '').split('.');
  if (!dd || !mm) return '';
  const now = new Date();
  let y = now.getFullYear();
  if (now.getMonth() >= 9 && Number(mm) <= 3) y += 1; // דצמבר → ינואר של השנה הבאה
  return `${y}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
};

function MatchEditor({ weekId, match, onClose, onSaved }) {
  const isNew = !match;
  const [leagues, setLeagues] = useState([]);
  const [f, setF] = useState(() => ({
    team1: match?.team1 || '', team2: match?.team2 || '',
    date: toYMD(match?.date), time: match?.time || '20:00',
    leagueId: match?.leagueId?._id || match?.leagueId || '',
    homeWin: match?.odds?.homeWin ?? '', draw: match?.odds?.draw ?? '', awayWin: match?.odds?.awayWin ?? ''
  }));
  const [res, setRes] = useState({ g1: match?.result?.team1Goals ?? '', g2: match?.result?.team2Goals ?? '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch(`${API_URL}/leagues/active`).then((r) => r.json()).then((l) => setLeagues(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const odds = () => {
    const o = {};
    for (const k of ['homeWin', 'draw', 'awayWin']) { const n = parseFloat(f[k]); if (Number.isFinite(n) && n >= 1) o[k] = n; }
    return Object.keys(o).length === 3 ? o : undefined;
  };

  const save = async () => {
    setBusy(true);
    try {
      const body = { team1: f.team1.trim(), team2: f.team2.trim(), date: toDM(f.date), time: f.time, leagueId: f.leagueId || undefined, odds: odds() };
      if (isNew) await send('/matches', 'POST', { ...body, weekId });
      else await send(`/matches/${match._id}`, 'PATCH', body);
      toast.success(isNew ? 'המשחק נוסף' : 'המשחק עודכן');
      onSaved();
    } catch (e) { toast.error(e.message); setBusy(false); }
  };
  const saveResult = async () => {
    setBusy(true);
    try {
      await send(`/matches/${match._id}/result`, 'PATCH', { team1Goals: Number(res.g1), team2Goals: Number(res.g2) });
      await send(`/scores/calculate/${weekId}`, 'POST', { matchId: match._id });
      toast.success('התוצאה נשמרה והניקוד חושב');
      onSaved();
    } catch (e) { toast.error(e.message); setBusy(false); }
  };
  const clearResult = async () => {
    if (!window.confirm('למחוק את התוצאה? הניקוד של המשחק יתאפס')) return;
    setBusy(true);
    try {
      await send(`/matches/${match._id}/result`, 'DELETE');
      await send(`/scores/calculate/${weekId}`, 'POST', {});
      toast.success('התוצאה נמחקה');
      onSaved();
    } catch (e) { toast.error(e.message); setBusy(false); }
  };

  const label = { display: 'block', fontSize: 'var(--fs-xs)', fontWeight: 700, marginTop: 8 };
  const valid = f.team1.trim() && f.team2.trim() && f.date && f.time && (f.leagueId || !isNew);
  const resValid = res.g1 !== '' && res.g2 !== '' && Number(res.g1) >= 0 && Number(res.g2) >= 0;
  return (
    <Sheet title={isNew ? '➕ משחק ידני' : `✏️ ${match.team1} - ${match.team2}`} onClose={onClose}>
      {!isNew && (
        <div style={{ ...card, background: 'var(--surface-2, #f8f9fc)', boxShadow: 'none', marginTop: '0.7rem' }}>
          <b style={{ fontSize: 'var(--fs-sm)' }}>⚽ תוצאה</b>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>בדרך כלל מגיעה לבד מ-365. כאן - אם היא לא הגיעה או שצריך לתקן</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, justifyContent: 'center' }} dir="ltr">
            <input inputMode="numeric" value={res.g1} onChange={(e) => setRes((r) => ({ ...r, g1: e.target.value.replace(/\D/g, '') }))} style={{ ...inputStyle, width: 64, textAlign: 'center', fontSize: '1.3rem', fontWeight: 900 }} aria-label={`שערים ${match.team1}`} />
            <b>-</b>
            <input inputMode="numeric" value={res.g2} onChange={(e) => setRes((r) => ({ ...r, g2: e.target.value.replace(/\D/g, '') }))} style={{ ...inputStyle, width: 64, textAlign: 'center', fontSize: '1.3rem', fontWeight: 900 }} aria-label={`שערים ${match.team2}`} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: 2 }}><span>{match.team2}</span><span>{match.team1}</span></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={{ ...primaryBtn, flex: 1 }} disabled={busy || !resValid} onClick={saveResult}>💾 לשמור תוצאה</button>
            {match.result && match.result.team1Goals != null && <button type="button" style={{ ...soft, marginTop: '0.8rem' }} disabled={busy} onClick={clearResult}>למחוק</button>}
          </div>
        </div>
      )}

      <label style={label}>קבוצת בית<input value={f.team1} onChange={set('team1')} style={{ ...inputStyle, marginTop: 4 }} /></label>
      <label style={label}>קבוצת חוץ<input value={f.team2} onChange={set('team2')} style={{ ...inputStyle, marginTop: 4 }} /></label>
      <div style={{ display: 'flex', gap: 8 }}>
        <label style={{ ...label, flex: 1 }}>תאריך<input type="date" value={f.date} onChange={set('date')} style={{ ...inputStyle, marginTop: 4 }} /></label>
        <label style={{ ...label, flex: 1 }}>שעה<input type="time" value={f.time} onChange={set('time')} style={{ ...inputStyle, marginTop: 4 }} /></label>
      </div>
      <label style={label}>ליגת כדורגל
        <select value={f.leagueId} onChange={set('leagueId')} style={{ ...inputStyle, marginTop: 4 }}>
          <option value="">בחירה...</option>
          {groupLeagues(leagues).map((g) => (
            <optgroup key={g.key} label={`${g.icon} ${g.label}`}>
              {g.leagues.map((l) => <option key={l._id} value={l._id}>{l.name}{l.region && g.key === 'league' ? ` · ${l.region}` : ''}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div style={label}>יחסים (לא חובה)</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {[['homeWin', '1'], ['draw', 'X'], ['awayWin', '2']].map(([k, l]) => (
          <label key={k} style={{ flex: 1, fontSize: 'var(--fs-xs)', textAlign: 'center' }}>{l}<input inputMode="decimal" value={f[k]} onChange={set(k)} style={{ ...inputStyle, marginTop: 2, textAlign: 'center' }} /></label>
        ))}
      </div>
      <button type="button" style={primaryBtn} disabled={busy || !valid} onClick={save}>{busy ? 'רגע...' : isNew ? '➕ להוסיף את המשחק' : '💾 לשמור שינויים'}</button>
    </Sheet>
  );
}

// ── הגדרות הליגה ───────────────────────────────────────────────────
// part: 'details' (שם, תמונה, הזמנה) או 'rules' (ניקוד וכללים) - מסך אחד מתוך
// ההגדרות. בלי part - הכל יחד, כמו אצל המנהל הראשי
export function LeagueTab({ league: initial, onChanged, hideDelete = false, part = null }) {
  const [lg, setLg] = useState(null);
  const [name, setName] = useState(initial.name);
  useEffect(() => { fetch(`${API_URL}/private-leagues/${initial._id}`).then(json).then((x) => { setLg(x); setName(x.name); }).catch(() => setLg(initial)); }, [initial]);
  const patch = async (body, ok) => {
    try { const x = await send(`/private-leagues/${initial._id}`, 'PATCH', body); setLg(x); if (ok) toast.success(ok); onChanged && onChanged(x); } catch (e) { toast.error(e.message); }
  };
  const upload = async (file) => {
    if (!file) return;
    try {
      const dataUrl = await resizeImage(file);
      const x = await send(`/private-leagues/${initial._id}/image`, 'PUT', { dataUrl });
      setLg((p) => ({ ...p, ...x })); onChanged && onChanged(x); toast.success('התמונה עודכנה');
    } catch (e) { toast.error(e.message || 'העלאת התמונה נכשלה'); }
  };
  if (!lg) return null;
  const details = !part || part === 'details';
  const rules = !part || part === 'rules';
  return (
    <div>
      {details && <div style={{ ...card, textAlign: 'center' }}>
        <label style={{ cursor: 'pointer', display: 'inline-block', position: 'relative' }} aria-label="החלפת תמונת הליגה">
          <LeagueBadge league={lg} size={92} />
          <span style={{ position: 'absolute', bottom: 0, left: 0, background: 'var(--surface, #fff)', borderRadius: '50%', width: 30, height: 30, display: 'grid', placeItems: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>📷</span>
          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => upload(e.target.files && e.target.files[0])} />
        </label>
        <div>
          <label style={{ ...soft, display: 'inline-block', marginTop: 8, cursor: 'pointer' }}>
            📷 {lg.imageVersion > 0 ? 'החלפת תמונה' : 'העלאת תמונה לליגה'}
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => upload(e.target.files && e.target.files[0])} />
          </label>
        </div>
        {lg.imageVersion > 0 && (
          <div><button type="button" style={{ ...soft, marginTop: 6, padding: '0.3rem 0.7rem', fontSize: 'var(--fs-xs)' }} onClick={async () => { try { const x = await send(`/private-leagues/${initial._id}/image`, 'DELETE'); setLg((p) => ({ ...p, ...x })); onChanged && onChanged(x); } catch (e) { toast.error(e.message); } }}>להסיר תמונה</button></div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: '0.7rem' }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} style={inputStyle} aria-label="שם הליגה" />
          <button type="button" style={soft} disabled={name.trim().length < 2 || name.trim() === lg.name} onClick={() => patch({ name }, 'השם נשמר')}>שמירה</button>
        </div>
      </div>}

      {details && <div style={card} data-tour="manage-invite">
        <b style={{ fontSize: 'var(--fs-md)' }}>🔗 הזמנת חברים</b>
        <InviteShare league={lg} />
        <div style={{ display: 'flex', gap: 8, marginTop: '0.5rem' }}>
          <button type="button" style={soft} onClick={async () => { if (!window.confirm('ליצור קישור חדש? הקישור הקודם יפסיק לעבוד')) return; try { const x = await send(`/private-leagues/${initial._id}/invite`, 'POST'); setLg(x); toast.success('נוצר קישור חדש'); } catch (e) { toast.error(e.message); } }}>♻️ קישור חדש</button>
        </div>
        <Toggle on={lg.inviteOpen} onChange={(v) => patch({ inviteOpen: v }, v ? 'ההצטרפות פתוחה' : 'ההצטרפות נסגרה')} label="הצטרפות בקישור פתוחה" sub="כשכבוי - הקישור לא עובד, גם למי שכבר קיבל אותו" />
      </div>}

      {/* משחק שהגיע להארכה: לפי 90 הדקות או לפי סוף ההארכה. חל על תוצאות
          שמתעדכנות מעכשיו; פנדלים לא נספרים בשום מצב */}
      {rules && <div style={card}>
        <b style={{ fontSize: 'var(--fs-sm)' }}>⏱️ משחק שהגיע להארכה נספר לפי</b>
        <div role="radiogroup" aria-label="ניקוד במשחק עם הארכה" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: '0.5rem' }}>
          {[['90', '90 דקות', 'כולל תוספת הזמן'], ['full', 'משחק מלא', 'כולל הארכה, בלי פנדלים']].map(([v, t, sub]) => {
            const on = (lg.scoringMode || '90') === v;
            return (
              <button key={v} type="button" role="radio" aria-checked={on} onClick={() => !on && patch({ scoringMode: v }, v === 'full' ? 'מעכשיו נספר כולל הארכה' : 'מעכשיו נספר לפי 90 דקות')} style={{
                padding: '0.55rem 0.4rem', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center', color: 'var(--text, #23272f)',
                border: on ? '2px solid var(--theme-primary, #a50044)' : '1.5px solid var(--border, #e5e7eb)', background: on ? 'var(--surface-2, #f8f9fc)' : 'var(--surface, #fff)'
              }}>
                <b style={{ display: 'block', fontSize: 'var(--fs-sm)' }}>{on ? '✓ ' : ''}{t}</b>
                <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{sub}</span>
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: 6 }}>חל על משחקים שהתוצאה שלהם תתעדכן מעכשיו</div>
        {(lg.scoringMode || '90') === '90' && <ExtraTimeRule rules={lg.rules} patch={patch} />}
      </div>}

      {rules && <RulesCard rules={lg.rules} patch={patch} cardStyle={card} />}

      {!part && <div style={card}>
        <Toggle on={lg.mccannkey} onChange={(v) => patch({ mccannkey: v }, v ? '🐒 McCannkey מצטרף לליגה' : 'McCannkey יצא מהליגה')} label="🐒 McCannkey משחק בליגה" sub="שחקן ממוחשב שמהמר לפי הסטטיסטיקה, ומופיע בטבלה בלי מקום" />
      </div>}

      {!part && !lg.isMain && !hideDelete && <DeleteLeague league={lg} />}
    </div>
  );
}

// מחיקת הליגה: אזהרה, ואז הקלדת שם הליגה לאישור. מחיקה רכה - הליגה נעלמת
// לכולם, והמנהל הראשי יכול לשחזר אותה בתקופת החסד
function DeleteLeague({ league }) {
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const del = async () => {
    setBusy(true);
    try {
      await send(`/private-leagues/${league._id}`, 'DELETE', { confirmName: typed });
      setLeague(null);
      window.location.reload();
    } catch (e) { toast.error(e.message); setBusy(false); }
  };
  return (
    <>
      <button type="button" onClick={() => setStep(1)} style={{ ...soft, width: '100%', color: 'var(--bad-fg, #b3261e)', borderColor: 'var(--bad-fg, #f3b4b0)', marginBottom: '1rem' }}>🗑️ מחיקת הליגה</button>
      {step > 0 && (
        <Sheet title="🗑️ למחוק את הליגה?" onClose={() => { setStep(0); setTyped(''); }}>
          <div style={{ textAlign: 'center', margin: '0.6rem 0' }}><GoliSprite mood="sad" size={70} talk={false} /></div>
          <div style={{ fontSize: 'var(--fs-sm)', lineHeight: 1.6 }}>
            הליגה <b>"{league.name}"</b> תיעלם מיד לכל החברים - השבועות, ההימורים, הטבלאות והסטטיסטיקה שלה.
            <br />אם זו טעות, אפשר לבקש מהמנהל הראשי לשחזר אותה בתקופה הקרובה.
          </div>
          {step === 1 && <button type="button" style={{ ...primaryBtn, background: '#b3261e' }} onClick={() => setStep(2)}>כן, אני רוצה למחוק</button>}
          {step === 2 && (
            <>
              <label style={{ display: 'block', fontSize: 'var(--fs-sm)', fontWeight: 700, marginTop: '0.8rem' }}>
                לאישור, מקלידים את שם הליגה: <b>{league.name}</b>
                <input value={typed} onChange={(e) => setTyped(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} aria-label="שם הליגה לאישור" />
              </label>
              <button type="button" style={{ ...primaryBtn, background: '#b3261e' }} disabled={busy || typed.trim() !== league.name} onClick={del}>{busy ? 'רגע...' : '🗑️ למחוק את הליגה'}</button>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}

// סיור עם גולי בפעם הראשונה שנכנסים לניהול ליגה (ושוב מ"איך זה עובד"):
// מאיר את הכפתורים האמיתיים ועובר בין הלשוניות לבד (components/Walkthrough.js)
const manageTour = (league) => [
  { id: 'm-welcome', tab: 'status', title: `ברוכים הבאים לניהול "${league.name}"!`, body: <>כאן מנהלים את הליגה: מצב, שבועות, משחקים, חברים ותשלום. אראה לך בדקה.</>, cta: 'יאללה' },
  { id: 'm-status', tab: 'status', target: 'manage-tab-status', title: '📊 מצב הליגה', body: <>כאן מתחילים: מי עוד לא הימר, מי לא שילם, מי נעלם, ומה מחכה לך (משחק בלי תוצאה, תשלום לאישור). לחיצה על ריבוע לוקחת למקום שמטפלים בו.</> },
  { id: 'm-week', tab: 'weeks', target: 'manage-new-week', title: 'שבוע חדש בשלושה צעדים', body: <>1. בוחרים ליגות כדורגל ותאריכים. 2. מסמנים משחקים מהרשימה. 3. נותנים שם, בודקים ו<b>🚀 מפעילים</b> - וכולם מקבלים התראה.</> },
  { id: 'm-results', tab: 'weeks', target: 'manage-new-week', title: 'התוצאות והניקוד - לבד', body: <>התוצאות מגיעות אוטומטית, והניקוד מחושב אחרי כל משחק. אם משהו לא הגיע - נכנסים לשבוע ומזינים ידנית עם ✏️.</> },
  { id: 'm-invite', tab: 'members', target: 'manage-invite', title: 'מזמינים את החבר׳ה', body: <>שולחים את קישור ההזמנה בוואטסאפ, והם מצטרפים לבד.</> },
  { id: 'm-members', tab: 'members', target: 'manage-members', title: 'החברים והתשלומים', body: <>רשימה אחת: מי בליגה, ומי שילם החודש. <b>המתג</b> קובע מי נספר בטבלה החודשית, ו-<b>⋮</b> פותח עוד פעולות, כמו הוצאה מהליגה (ההיסטוריה נשמרת).</> },
  { id: 'm-settings', tab: 'settings', target: 'manage-settings', title: '⚙️ הגדרות', body: <>כל מה שמגדירים פעם אחת: שם ותמונה, כללים, תשלום וההתראות שלך. לחיצה על שורה פותחת אותה.</> },
  { id: 'm-pay', tab: 'settings:pay', target: 'manage-paylink', title: 'תשלום חודשי', body: <>מדביקים כאן קישור לקבוצת הביט. מי שלא שילם רואה פס קטן ולוחץ "שילמתי", ואז מאשרים בלשונית <b>חברים</b>.</> },
  { id: 'm-rules', tab: 'settings:rules', target: 'manage-rules', title: '🎲 כללים מיוחדים', body: <>רוצים קצת פלפל? <b>🚀 משחק בוסט</b> - כל שחקן מכפיל את הנקודות במשחק אחד בשבוע. <b>🎯 בול במשחק שערים</b> - בול במשחק עם הרבה שערים שווה יותר. <b>🐺 נגד הזרם</b> - היחיד שהימר על קבוצה שניצחה מקבל בונוס. ומתחת ל-90 דקות: <b>⏳ הימור הארכה</b> - מי שהימר תיקו במשחק נוקאאוט מנחש גם את סוף ההארכה. הכל כבוי עד שמדליקים, וחל מרגע ההדלקה.</> },
  { id: 'm-done', tab: 'weeks', target: 'manage-new-week', title: 'וזהו - מתחילים!', body: <>שולחים הזמנה, פותחים שבוע ראשון, והליגה באוויר. <b>❔ איך זה עובד</b> מחזיר את הסיור.</>, cta: 'יאללה, מתחילים!' }
];

// ── לשונית הגדרות ───────────────────────────────────────────────────
const SUBS = { details: '🏟️ פרטי הליגה', rules: '🎲 כללים וניקוד', pay: '💳 תשלום ותזכורת', alerts: '🔔 ההתראות שלי' };
const REMIND = { 0: 'ביום האחרון של החודש', 7: 'שבוע לפני סוף החודש' };

function SettingsRow({ icon, title, sub, onClick }) {
  return (
    <button type="button" className="manage-row" onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 11, width: '100%', padding: '0.65rem 0', border: 'none', background: 'none',
      textAlign: 'start', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text, #23272f)', borderBottom: '1px solid var(--border, #eef0f3)'
    }}>
      <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, flex: 'none', display: 'grid', placeItems: 'center', fontSize: 19, background: 'var(--surface-3, #f0f2f5)' }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 'var(--fs-sm)' }}>{title}</b>
        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)' }}>{sub}</span>
      </span>
      <span aria-hidden="true" style={{ color: 'var(--text-3, #5f6670)', fontSize: 18 }}>‹</span>
    </button>
  );
}

function SettingsTab({ league, sub, onSub, onChanged }) {
  const [lg, setLg] = useState(league);
  const [pay, setPay] = useState(null); // { link, reminder }
  useEffect(() => { setLg(league); }, [league]);
  // השורה של התשלום מתעדכנת בכל חזרה לרשימה
  useEffect(() => {
    if (sub) return undefined;
    let alive = true;
    Promise.all([
      fetch(`${API_URL}/payments/league/${league._id}`).then(json),
      fetch(`${API_URL}/payments/league/${league._id}/reminder`).then(json)
    ]).then(([p, reminder]) => { if (alive) setPay({ link: p.link, reminder }); }).catch(() => {});
    return () => { alive = false; };
  }, [league._id, sub]);
  const changed = (x) => { setLg((p) => ({ ...p, ...x })); onChanged && onChanged(x); };
  const monkey = async (v) => {
    setLg((p) => ({ ...p, mccannkey: v }));
    try { changed(await send(`/private-leagues/${league._id}`, 'PATCH', { mccannkey: v })); toast.success(v ? '🐒 McCannkey מצטרף לליגה' : 'McCannkey יצא מהליגה'); } catch (e) { setLg((p) => ({ ...p, mccannkey: !v })); toast.error(e.message); }
  };

  if (sub) {
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.6rem' }}>
          <button type="button" style={soft} onClick={() => onSub(null)}>→ הגדרות</button>
          <b style={{ background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', borderRadius: 12, padding: '0.5rem 0.8rem', fontSize: 'var(--fs-sm)' }}>{SUBS[sub]}</b>
        </div>
        {(sub === 'details' || sub === 'rules') && <LeagueTab league={league} onChanged={changed} part={sub} />}
        {sub === 'pay' && <PaymentsPanel league={league} setupOnly />}
        {sub === 'alerts' && <><ManagerAlertSettings /><SentPushList /></>}
      </div>
    );
  }
  const full = lg.scoringMode === 'full';
  const on = ['boost', 'bigExact', 'contrarian'].filter((k) => lg.rules?.[k]?.enabled).length + (!full && lg.rules?.extraTime?.enabled ? 1 : 0);
  const r = pay?.reminder;
  const paySub = !pay ? 'קישור לביט ותזכורת למי שלא שילם'
    : !pay.link ? 'אין קישור, אז אין תשלום בליגה'
      : r?.enabled ? `תזכורת ${REMIND[r.daysBefore] || `${r.daysBefore} ימים לפני סוף החודש`}` : 'יש קישור · התזכורת כבויה';
  return (
    <div>
      <div style={{ ...card, padding: '0.3rem 0.85rem' }} data-tour="manage-settings">
        <SettingsRow icon="🏟️" title="פרטי הליגה" sub="שם, תמונה וקישור הזמנה" onClick={() => onSub('details')} />
        <SettingsRow icon="🎲" title="כללים וניקוד" sub={`${full ? 'משחק מלא' : '90 דקות'} · ${on === 0 ? 'בלי כללים מיוחדים' : on === 1 ? 'כלל מיוחד אחד דולק' : `${on} כללים מיוחדים דולקים`}`} onClick={() => onSub('rules')} />
        <SettingsRow icon="💳" title="תשלום ותזכורת" sub={paySub} onClick={() => onSub('pay')} />
        <SettingsRow icon="🔔" title="ההתראות שלי" sub="מה מגיע אליי, ומה כבר נשלח לחברים" onClick={() => onSub('alerts')} />
        <Toggle on={lg.mccannkey} onChange={monkey} label="🐒 McCannkey משחק בליגה" sub="שחקן ממוחשב שמהמר לפי הסטטיסטיקות. מופיע בטבלה בלי מקום" />
      </div>
      {!lg.isMain && <DeleteLeague league={lg} />}
    </div>
  );
}

// ── המסך ───────────────────────────────────────────────────────────
const TABS = [['status', 'מצב'], ['weeks', 'שבועות'], ['members', 'חברים'], ['settings', 'הגדרות']];

export default function ManageView({ league, onLeagueChanged, active = true }) {
  // "settings:pay" = הלשונית הגדרות, ישר במסך התשלום
  const [at, setAt] = useState('status');
  const [tab, sub = null] = at.split(':');
  const setTab = (k) => {
    setAt(k);
    // מסך חדש מתחיל מלמעלה, בלי לקפוץ כשכבר רואים את ראש המסך
    const top = rootRef.current ? rootRef.current.getBoundingClientRect().top : 0;
    if (top < 0) window.scrollTo(0, window.scrollY + top - 8);
  };
  useBackClose(active && tab === 'settings' && !!sub, () => setTab('settings'));
  const rootRef = useRef(null);
  const introKey = league ? `manage_intro:${league._id}` : '';
  const [intro, setIntro] = useState(() => {
    try { return !!league && !isViewingAs() && !localStorage.getItem(introKey); } catch (e) { return false; }
  });
  const closeIntro = () => { try { localStorage.setItem(introKey, '1'); } catch (e) { /* כלום */ } setIntro(false); };
  if (!league) return null;
  return (
    <div ref={rootRef}>
      <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 10, padding: '0.55rem 0.85rem' }}>
        <LeagueBadge league={league} size={38} />
        <b style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-md)' }}>{league.name}</b>
        <button type="button" onClick={() => setIntro(true)} style={{ ...soft, padding: '0.35rem 0.6rem', fontSize: 'var(--fs-xs)' }}>❔ איך זה עובד</button>
      </div>
      {intro && <Walkthrough steps={manageTour(league)} onTab={setAt} onClose={closeIntro} />}
      <div role="tablist" aria-label="ניהול הליגה" style={{ display: 'grid', gridTemplateColumns: `repeat(${TABS.length}, 1fr)`, gap: 4, padding: 4, borderRadius: 14, background: 'var(--surface-3, #f0f2f5)', marginBottom: '0.75rem' }}>
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" data-tour={`manage-tab-${k}`} aria-selected={tab === k} onClick={() => setTab(k)} style={{
            minHeight: 42, padding: '0 0.2rem', borderRadius: 11, border: 'none', fontWeight: tab === k ? 800 : 600, fontSize: 'var(--fs-sm)', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
            background: tab === k ? 'var(--surface, #fff)' : 'transparent', color: tab === k ? 'var(--theme-primary-text, #a50044)' : 'var(--text-3, #5f6670)',
            boxShadow: tab === k ? '0 2px 8px rgba(0,0,0,0.1)' : 'none'
          }}>{label}</button>
        ))}
      </div>
      {tab === 'status' && <ManageStatus league={league} onTab={setTab} />}
      {tab === 'weeks' && <WeeksTab active={active} league={league} />}
      {tab === 'members' && <ManageMembers league={league} onTab={setTab} />}
      {tab === 'settings' && <SettingsTab league={league} sub={sub} onSub={(k) => setTab(k ? `settings:${k}` : 'settings')} onChanged={onLeagueChanged} />}
    </div>
  );
}
