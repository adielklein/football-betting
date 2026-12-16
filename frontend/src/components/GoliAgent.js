import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import GoliSprite from './GoliSprite';
import { Sheet } from './player/LeagueSheets';
import { API_URL } from '../config';
import { toast } from '../services/toast';
import { reducedMotion } from '../services/motion';

// 🤖 גולי-בוט: גולי מרחף בגרסת רובוט AI, לסוכן של המנהלים (backend/routes/agent.js).
//
// מדברים איתו בשפה חופשית ("תכין את הסופ"ש עם הפרמיירליג", "ארסנל סיטי 3-1").
// הוא עונה ומציע פעולות ככרטיסים; שום דבר לא קורה בלי "אשר". פעולה מאושרת
// רצה מכאן, דרך אותם נתיבים בשרת שהכפתורים הרגילים משתמשים בהם - עם
// ההרשאות של המשתמש. מנהל זוטר מקבל רק את הפעולות שלו, על הליגה שלו בלבד
// (השרת מסנן את הכלים, את ההצעות, ובודק שוב בביצוע).
//
// אחרי פעולה שבוצעה נשלח האירוע 'goli-agent-done', והמסכים טוענים מחדש.

export const AGENT_DONE = 'goli-agent-done';
const NEW_WEEK = '{{newWeek}}';

const WELCOME = {
  role: 'model',
  text: 'היי! אני גולי-בוט 🤖 אפשר לבקש ממני לפתוח שבוע, לייבא משחקים, לפתוח להימורים, להזין תוצאות, לחשב ניקוד ולשלוח תזכורת. כל פעולה מחכה לאישור שלך.',
  local: true
};
const QUICK = ['מה המצב?', 'תכין את השבוע הבא', 'תזכורת למי שעוד לא הימר', 'לחשב ניקוד לשבוע האחרון'];

// השיחה נשמרת בזיכרון של הדף, לפי מפתח (ליגה), כדי שרענון של המסך שמעליו
// (אחרי פעולה) לא ימחק אותה
const memory = new Map();

const STATE_LABEL = { done: '✅ בוצע', error: '⚠️ נכשל', rejected: '✖ נדחה', running: '⏳ מבצע...' };

// סיכום מה קרה להצעות, כדי שבתור הבא הסוכן ידע מה אושר ומה לא
const withOutcome = (m) => {
  if (!m.actions?.length) return m.text;
  const lines = m.actions.filter((a) => a.steps?.length).map((a) => `${a.title} - ${a.state === 'done' ? 'אושר ובוצע' : a.state === 'rejected' ? 'נדחה' : a.state === 'error' ? `נכשל (${a.error || ''})` : 'ממתין לאישור'}`);
  return lines.length ? `${m.text}\n[הצעות: ${lines.join('; ')}]` : m.text;
};

export default function GoliAgent({ scope = 'default' }) {
  const mem = memory.get(scope) || { msgs: [WELCOME], saved: {}, open: false };
  memory.set(scope, mem);
  const [status, setStatus] = useState(null);
  const [open, setOpenState] = useState(mem.open);
  const setOpen = (v) => { mem.open = v; setOpenState(v); };
  const [msgs, setMsgsState] = useState(mem.msgs);
  const setMsgs = (fn) => setMsgsState((cur) => { const next = typeof fn === 'function' ? fn(cur) : fn; mem.msgs = next; return next; });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = useRef(mem.saved); // מזהים שנוצרו בהצעות קודמות (השבוע החדש)
  const listRef = useRef(null);
  const still = reducedMotion();

  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/agent/status`).then((r) => (r.ok ? r.json() : null)).then((s) => { if (alive) setStatus(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, busy, open]);

  if (!status?.allowed || !status.enabled) return null;

  const send = async (text) => {
    const t = String(text || '').trim();
    if (!t || busy) return;
    const next = [...msgs, { role: 'user', text: t }];
    setMsgs(next);
    setInput('');
    setBusy(true);
    try {
      const r = await fetch(`${API_URL}/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.filter((m) => !m.local).map((m) => ({ role: m.role, text: withOutcome(m) })) })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || 'משהו השתבש');
      setMsgs((cur) => [...cur, { role: 'model', text: j.reply, actions: (j.actions || []).map((a, i) => ({ ...a, key: `${Date.now()}_${i}`, state: a.steps?.length ? 'pending' : 'note' })) }]);
    } catch (e) {
      setMsgs((cur) => [...cur, { role: 'model', text: `🔌 ${e.message}`, local: true }]);
    } finally {
      setBusy(false);
    }
  };

  const setAction = (key, patch) => setMsgs((cur) => cur.map((m) => (m.actions ? { ...m, actions: m.actions.map((a) => (a.key === key ? { ...a, ...patch } : a)) } : m)));

  const needsNewWeek = (a) => JSON.stringify(a.steps).includes(NEW_WEEK);
  const blocked = (a) => needsNewWeek(a) && !saved.current.newWeek;

  const run = async (a) => {
    if (a.state !== 'pending' || blocked(a)) return;
    if (a.danger && !window.confirm(`${a.title}?\n${a.detail || ''}\n\nאי אפשר לבטל את זה.`)) return;
    setAction(a.key, { state: 'running' });
    try {
      for (const raw of a.steps) {
        const step = JSON.parse(JSON.stringify(raw).split(NEW_WEEK).join(saved.current.newWeek || ''));
        const r = await fetch(`${API_URL}${step.path}`, {
          method: step.method,
          headers: { 'Content-Type': 'application/json' },
          ...(step.body ? { body: JSON.stringify(step.body) } : {})
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || `שגיאה ${r.status}`);
        if (step.saveAs && j._id) saved.current[step.saveAs] = j._id;
      }
      setAction(a.key, { state: 'done' });
      window.dispatchEvent(new Event(AGENT_DONE));
      window.dispatchEvent(new Event('scores-updated'));
    } catch (e) {
      setAction(a.key, { state: 'error', error: e.message });
      toast.error?.(e.message);
    }
  };

  const runAll = async (actions) => {
    for (const a of actions) {
      if (a.state !== 'pending') continue;
      if (a.danger) continue; // מחיקות - רק אחת-אחת, עם אישור נוסף
      // eslint-disable-next-line no-await-in-loop
      await run(a);
    }
  };

  return (
    <>
      <style>{CSS}</style>
      {!open && createPortal(
        <button type="button" className={`goli-bot${still ? ' still' : ''}${busy ? ' thinking' : ''}`} style={{ bottom: 'calc(var(--bottom-nav-h, 0px) + 26px + env(safe-area-inset-bottom, 0px))' }}
          onClick={() => setOpen(true)} aria-label="גולי-בוט - הסוכן החכם">
          <span className="goli-bot__glow" aria-hidden="true" />
          <span className="goli-bot__ring" aria-hidden="true" />
          <span className="goli-bot__antenna" aria-hidden="true"><i /></span>
          <span className="goli-bot__body"><GoliSprite mood="idle" size={50} still talk={false} costume={false} /></span>
          <span className="goli-bot__visor" aria-hidden="true" />
          <span className="goli-bot__ear l" aria-hidden="true" /><span className="goli-bot__ear r" aria-hidden="true" />
          <span className="goli-bot__chip" aria-hidden="true">AI</span>
        </button>,
        document.body
      )}

      {open && (
        <Sheet title="🤖 גולי-בוט" sub={status.role === 'admin' ? 'הסוכן של המנהל הראשי · כל פעולה מחכה לאישור' : 'הסוכן של מנהל הליגה · כל פעולה מחכה לאישור'}
          onClose={() => setOpen(false)} labelId="goli-agent-title">
          <div ref={listRef} style={{ maxHeight: '56vh', overflowY: 'auto', margin: '0.7rem -0.2rem 0', padding: '0 0.2rem' }}>
            {msgs.map((m, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-start' : 'flex-end', marginBottom: 8 }}>
                <div style={m.role === 'user' ? bubbleUser : bubbleBot}>{m.text}</div>
                {m.actions?.map((a) => (
                  <ActionCard key={a.key} a={a} blocked={blocked(a)} onRun={() => run(a)} onReject={() => setAction(a.key, { state: 'rejected' })} />
                ))}
                {m.actions?.filter((a) => a.state === 'pending' && !a.danger).length > 1 && (
                  <button type="button" style={allBtn} onClick={() => runAll(m.actions)}>✅ אשר הכל</button>
                )}
              </div>
            ))}
            {busy && <div className="goli-bot__typing" style={{ ...bubbleBot, alignSelf: 'flex-end', marginRight: 0, marginLeft: 'auto', width: 'fit-content' }}>🤖 חושב<span>.</span><span>.</span><span>.</span></div>}
          </div>

          {msgs.length === 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '0.4rem 0' }}>
              {QUICK.map((q) => <button key={q} type="button" style={chip} onClick={() => send(q)}>{q}</button>)}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); send(input); }} style={{ display: 'flex', gap: 6, marginTop: '0.6rem' }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="מה לעשות?" maxLength={600} disabled={busy}
              style={{ flex: 1, padding: '0.7rem 0.8rem', borderRadius: 12, border: '1.5px solid var(--border, #e5e7eb)', fontSize: 16, fontFamily: 'inherit', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #222)' }} />
            <button type="submit" disabled={busy || !input.trim()} style={{ ...sendBtn, opacity: busy || !input.trim() ? 0.5 : 1 }} aria-label="שליחה">➤</button>
          </form>
        </Sheet>
      )}
    </>
  );
}

function ActionCard({ a, blocked, onRun, onReject }) {
  const [more, setMore] = useState(false);
  const lines = (a.detail || '').split('\n');
  const long = lines.length > 4;
  const shown = long && !more ? lines.slice(0, 4) : lines;
  const accent = a.danger ? '#dc2626' : a.state === 'note' ? '#6b7280' : '#0891b2';
  return (
    <div style={{ width: '92%', marginTop: 6, border: `1.5px solid ${accent}`, borderRadius: 14, padding: '0.55rem 0.7rem', background: 'var(--surface, #fff)', boxShadow: '0 2px 10px rgba(0,0,0,0.06)' }}>
      <div style={{ fontWeight: 800, fontSize: 'var(--fs-sm)', color: a.danger ? '#dc2626' : 'var(--text, #222)' }}>{a.danger ? '⚠️ ' : a.state === 'note' ? 'ℹ️ ' : '⚡ '}{a.title}</div>
      {a.detail && (
        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', whiteSpace: 'pre-line', marginTop: 3, lineHeight: 1.5 }}>
          {shown.join('\n')}
          {long && <button type="button" onClick={() => setMore(!more)} style={linkBtn}>{more ? 'פחות' : `ועוד ${lines.length - 4}...`}</button>}
        </div>
      )}
      {a.state === 'pending' && (
        <div style={{ display: 'flex', gap: 6, marginTop: 7 }}>
          <button type="button" onClick={onRun} disabled={blocked} style={{ ...okBtn, background: a.danger ? '#dc2626' : okBtn.background, opacity: blocked ? 0.45 : 1 }}>{a.danger ? 'מחק' : 'אשר'}</button>
          <button type="button" onClick={onReject} style={noBtn}>דחה</button>
          {blocked && <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', alignSelf: 'center' }}>קודם לאשר את פתיחת השבוע</span>}
        </div>
      )}
      {STATE_LABEL[a.state] && (
        <div style={{ marginTop: 5, fontSize: 'var(--fs-xs)', fontWeight: 800, color: a.state === 'done' ? '#16a34a' : a.state === 'error' ? '#dc2626' : 'var(--text-3, #888)' }}>
          {STATE_LABEL[a.state]}{a.state === 'error' && a.error ? ` - ${a.error}` : ''}
        </div>
      )}
    </div>
  );
}

const bubbleBase = { maxWidth: '88%', padding: '0.55rem 0.75rem', borderRadius: 16, fontSize: 'var(--fs-sm)', lineHeight: 1.5, whiteSpace: 'pre-wrap' };
const bubbleUser = { ...bubbleBase, background: 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))', color: '#fff', borderBottomRightRadius: 4 };
const bubbleBot = { ...bubbleBase, background: 'linear-gradient(135deg, #0f172a, #1e3a5f)', color: '#e0f7ff', borderBottomLeftRadius: 4, boxShadow: '0 0 0 1px rgba(34,211,238,0.35)' };
const chip = { border: '1.5px solid rgba(8,145,178,0.5)', background: 'rgba(34,211,238,0.08)', color: 'var(--text, #222)', borderRadius: 999, padding: '6px 11px', fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };
const okBtn = { flex: '0 0 auto', border: 'none', borderRadius: 10, padding: '6px 16px', fontWeight: 800, fontSize: 'var(--fs-sm)', color: '#fff', background: 'linear-gradient(135deg, #0891b2, #2563eb)', cursor: 'pointer', fontFamily: 'inherit' };
const noBtn = { flex: '0 0 auto', border: '1.5px solid var(--border, #e5e7eb)', borderRadius: 10, padding: '6px 14px', fontWeight: 700, fontSize: 'var(--fs-sm)', color: 'var(--text, #222)', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' };
const allBtn = { ...okBtn, marginTop: 6, width: '92%' };
const linkBtn = { border: 'none', background: 'none', color: '#0891b2', fontWeight: 800, cursor: 'pointer', padding: '0 4px', fontFamily: 'inherit', fontSize: 'inherit' };
const sendBtn = { width: 46, border: 'none', borderRadius: 12, color: '#fff', fontSize: 18, background: 'linear-gradient(135deg, #0891b2, #2563eb)', cursor: 'pointer', transform: 'scaleX(-1)' };

// הרובוט: גולי בתוך תא זכוכית כהה עם טבעת סורק מסתובבת, אנטנה מהבהבת,
// פס "מגן עיניים" זוהר, שבב AI, ומנוע ריחוף (זוהר מתחת שנושם עם התנועה)
const CSS = `
.goli-bot{position:fixed;left:14px;z-index:10400;width:66px;height:66px;border-radius:50%;border:none;padding:0;cursor:pointer;
  background:radial-gradient(circle at 35% 30%,#1e3a5f,#0b1220 70%);box-shadow:0 0 0 2px rgba(34,211,238,.85),0 0 18px rgba(34,211,238,.55),0 10px 22px rgba(0,0,0,.35);
  animation:goliBotHover 3.2s ease-in-out infinite;-webkit-tap-highlight-color:transparent}
.goli-bot:active{transform:scale(.94)}
.goli-bot__body{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;border-radius:50%;overflow:hidden}
.goli-bot__ring{position:absolute;inset:-6px;border-radius:50%;border:2px dashed rgba(34,211,238,.75);animation:goliBotSpin 9s linear infinite}
.goli-bot.thinking .goli-bot__ring{animation-duration:1.2s;border-color:#a78bfa}
.goli-bot__visor{position:absolute;left:12px;right:12px;top:24px;height:9px;border-radius:6px;pointer-events:none;
  background:linear-gradient(90deg,transparent,rgba(34,211,238,.55),transparent);mix-blend-mode:screen;animation:goliBotScan 2.6s ease-in-out infinite}
.goli-bot__antenna{position:absolute;top:-17px;left:50%;width:2px;height:14px;margin-left:-1px;background:linear-gradient(#94a3b8,#475569);border-radius:2px}
.goli-bot__antenna i{position:absolute;top:-6px;left:-3px;width:8px;height:8px;border-radius:50%;background:#22d3ee;box-shadow:0 0 8px #22d3ee,0 0 14px #22d3ee;animation:goliBotBlink 1.6s ease-in-out infinite}
.goli-bot.thinking .goli-bot__antenna i{background:#a78bfa;box-shadow:0 0 8px #a78bfa,0 0 16px #a78bfa;animation-duration:.5s}
.goli-bot__ear{position:absolute;top:22px;width:9px;height:22px;border-radius:5px;background:linear-gradient(90deg,#64748b,#cbd5e1 50%,#64748b);box-shadow:0 1px 3px rgba(0,0,0,.4)}
.goli-bot__ear.l{left:-6px}.goli-bot__ear.r{right:-6px}
.goli-bot__ear::after{content:'';position:absolute;left:2px;top:8px;width:5px;height:5px;border-radius:50%;background:#22d3ee;box-shadow:0 0 6px #22d3ee;animation:goliBotBlink 1.6s ease-in-out infinite .8s}
.goli-bot.thinking .goli-bot__ear::after{background:#a78bfa;box-shadow:0 0 6px #a78bfa;animation-duration:.5s}
.goli-bot__chip{position:absolute;bottom:-4px;right:-6px;font:900 10px/1 system-ui,sans-serif;letter-spacing:.5px;color:#0b1220;
  background:linear-gradient(135deg,#22d3ee,#a78bfa);padding:3px 5px;border-radius:7px;box-shadow:0 0 8px rgba(34,211,238,.7)}
.goli-bot__glow{position:absolute;left:50%;bottom:-16px;width:40px;height:10px;margin-left:-20px;border-radius:50%;
  background:radial-gradient(ellipse,rgba(34,211,238,.75),transparent 70%);filter:blur(2px);animation:goliBotThrust 3.2s ease-in-out infinite}
.goli-bot.still,.goli-bot.still *{animation:none!important}
.goli-bot__typing span{animation:goliBotDots 1.2s infinite;opacity:.2}
.goli-bot__typing span:nth-child(2){animation-delay:.2s}.goli-bot__typing span:nth-child(3){animation-delay:.4s}
@keyframes goliBotHover{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes goliBotThrust{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(.65);opacity:.5}}
@keyframes goliBotSpin{to{transform:rotate(360deg)}}
@keyframes goliBotBlink{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes goliBotScan{0%,100%{transform:translateX(-6px);opacity:.4}50%{transform:translateX(6px);opacity:.95}}
@keyframes goliBotDots{50%{opacity:1}}
`;
