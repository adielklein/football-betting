import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

// הדמות: גולי AI - הכדור עצמו הוא הרובוט, מאותה משפחה של דמויות השחקנים
// (public/avatars, כמו הקוף). לפי מצב: רגיל / חושב. כשיגיע גיליון הבעות
// משלו - מחליפים כאן את הקבצים לכל מצב
const BOT_IMG = { idle: '/avatars/robot.webp', thinking: '/avatars/robot.webp' };
const NEW_WEEK = '{{newWeek}}';

const WELCOME = {
  role: 'model',
  text: 'היי! אני גולי AI 🤖 אפשר לבקש ממני לפתוח שבוע, לייבא משחקים מ-365, לפתוח להימורים ולשלוח תזכורת למי שלא הימר. אפשר גם לצרף 📷 צילום מסך של רשימת משחקים (למשל מוואטסאפ) ואכין ממנה שבוע. תוצאות וניקוד מתעדכנים לבד. כל פעולה מחכה לאישור שלך.',
  local: true
};
const QUICK = ['מה המצב?', 'תכין את השבוע הבא', 'תכין את הסופ"ש רק עם המשחקים הגדולים', 'תזכורת למי שעוד לא הימר'];
// אפשר גם לצרף צילום מסך של רשימת משחקים (📷) - הוא ימצא אותם ב-365

// השיחה נשמרת בזיכרון של הדף, לפי מפתח (ליגה), כדי שרענון של המסך שמעליו
// (אחרי פעולה) לא ימחק אותה
const memory = new Map();

// מקטין צילום מסך לצד ארוך של 1600px, JPEG - קריא למודל וקטן לשליחה
const shrinkImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    resolve({ mime: 'image/jpeg', data: dataUrl.split(',')[1], url: dataUrl });
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
  img.src = url;
});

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
  const [image, setImage] = useState(null); // { mime, data, url } - צילום מסך לצרף
  const fileRef = useRef(null);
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

  // צילום מסך (למשל רשימת משחקים מוואטסאפ): מוקטן לפני השליחה
  const pickImage = async (file) => {
    if (!file) return;
    try { setImage(await shrinkImage(file)); } catch (e) { toast.error?.('לא הצלחתי לקרוא את התמונה'); }
  };

  const send = async (text) => {
    const pic = image;
    const t = String(text || '').trim() || (pic ? 'תכין שבוע עם המשחקים מהתמונה' : '');
    if (!t || busy) return;
    // התמונה נשלחת רק עם ההודעה הזו (בהיסטוריה נשאר רק הטקסט)
    const next = [...msgs, { role: 'user', text: t, ...(pic ? { thumb: pic.url } : {}) }];
    setMsgs(next);
    setInput('');
    setImage(null);
    setBusy(true);
    try {
      const r = await fetch(`${API_URL}/agent/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.filter((m) => !m.local).map((m) => ({ role: m.role, text: withOutcome(m) })),
          ...(pic ? { image: { mime: pic.mime, data: pic.data } } : {})
        })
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
          onClick={() => setOpen(true)} aria-label="גולי AI - הסוכן החכם">
          <span className="goli-bot__glow" aria-hidden="true" />
          <span className="goli-bot__aura" aria-hidden="true" />
          <img className="goli-bot__img" src={busy ? BOT_IMG.thinking : BOT_IMG.idle} alt="" draggable="false" />
          <span className="goli-bot__chip" aria-hidden="true">AI</span>
        </button>,
        document.body
      )}

      {open && (
        <Sheet title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><img src={BOT_IMG.idle} alt="" style={{ width: 30, height: 30 }} />גולי AI</span>} sub={status.role === 'admin' ? 'הסוכן של המנהל הראשי · כל פעולה מחכה לאישור' : 'הסוכן של מנהל הליגה · כל פעולה מחכה לאישור'}
          onClose={() => setOpen(false)} labelId="goli-agent-title">
          <div ref={listRef} style={{ maxHeight: '56vh', overflowY: 'auto', margin: '0.7rem -0.2rem 0', padding: '0 0.2rem' }}>
            {msgs.map((m, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-start' : 'flex-end', marginBottom: 8 }}>
                {m.thumb && <img src={m.thumb} alt="צילום מסך שצורף" style={{ maxWidth: 140, maxHeight: 180, borderRadius: 12, marginBottom: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.15)' }} />}
                <div style={m.role === 'user' ? bubbleUser : bubbleBot}>{m.text}</div>
                {m.actions?.map((a) => (
                  <ActionCard key={a.key} a={a} blocked={blocked(a)} onRun={() => run(a)} onReject={() => setAction(a.key, { state: 'rejected' })} />
                ))}
                {m.actions?.filter((a) => a.state === 'pending' && !a.danger).length > 1 && (
                  <button type="button" style={allBtn} onClick={() => runAll(m.actions)}>✅ אשר הכל</button>
                )}
              </div>
            ))}
            {busy && <div className="goli-bot__typing" style={{ ...bubbleBot, alignSelf: 'flex-end', marginRight: 0, marginLeft: 'auto', width: 'fit-content' }}>גולי AI חושב<span>.</span><span>.</span><span>.</span></div>}
          </div>

          {msgs.length === 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '0.4rem 0' }}>
              {QUICK.map((q) => <button key={q} type="button" style={chip} onClick={() => send(q)}>{q}</button>)}
            </div>
          )}

          {image && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: '0.5rem' }}>
              <img src={image.url} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 8 }} />
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', flex: 1 }}>צילום מסך מצורף - אפשר לשלוח כמו שהוא או לכתוב מה לעשות</span>
              <button type="button" onClick={() => setImage(null)} style={noBtn} aria-label="הסרת התמונה">✕</button>
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(input); }} style={{ display: 'flex', gap: 6, marginTop: '0.6rem' }}>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} style={{ ...sendBtn, transform: 'none', background: 'var(--surface-2, #f1f5f9)', color: 'var(--text, #222)', border: '1.5px solid var(--border, #e5e7eb)' }}
              aria-label="צירוף צילום מסך" title="צילום מסך של רשימת משחקים (למשל מוואטסאפ)">📷</button>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="מה לעשות?" maxLength={600} disabled={busy}
              style={{ flex: 1, padding: '0.7rem 0.8rem', borderRadius: 12, border: '1.5px solid var(--border, #e5e7eb)', fontSize: 16, fontFamily: 'inherit', background: 'var(--surface-2, #f8f9fc)', color: 'var(--text, #222)' }} />
            <button type="submit" disabled={busy || (!input.trim() && !image)} style={{ ...sendBtn, opacity: busy || (!input.trim() && !image) ? 0.5 : 1 }} aria-label="שליחה">➤</button>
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
// גולי AI מרחף: ההילה הציאנית נושמת, מנוע הריחוף זוהר מתחתיו, ובזמן חשיבה
// הכל עובר לסגול והוא מתנדנד קלות
const CSS = `
.goli-bot{position:fixed;left:12px;z-index:10400;width:70px;height:70px;border:none;padding:0;background:none;cursor:pointer;
  animation:goliBotHover 3.2s ease-in-out infinite;-webkit-tap-highlight-color:transparent}
.goli-bot:active .goli-bot__img{transform:scale(.92)}
.goli-bot__img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transition:transform .15s;
  filter:drop-shadow(0 0 6px rgba(34,211,238,.75)) drop-shadow(0 6px 10px rgba(0,0,0,.35))}
.goli-bot__aura{position:absolute;inset:6px;border-radius:50%;background:radial-gradient(circle,rgba(34,211,238,.35),transparent 70%);animation:goliBotAura 2.4s ease-in-out infinite}
.goli-bot.thinking{animation:goliBotHover 3.2s ease-in-out infinite,goliBotWobble .6s ease-in-out infinite}
.goli-bot.thinking .goli-bot__img{filter:drop-shadow(0 0 8px rgba(167,139,250,.95)) drop-shadow(0 6px 10px rgba(0,0,0,.35))}
.goli-bot.thinking .goli-bot__aura{background:radial-gradient(circle,rgba(167,139,250,.45),transparent 70%);animation-duration:.7s}
.goli-bot__chip{position:absolute;bottom:2px;right:-2px;font:900 10px/1 system-ui,sans-serif;letter-spacing:.5px;color:#0b1220;
  background:linear-gradient(135deg,#22d3ee,#a78bfa);padding:3px 5px;border-radius:7px;box-shadow:0 0 8px rgba(34,211,238,.7)}
.goli-bot__glow{position:absolute;left:50%;bottom:-12px;width:40px;height:10px;margin-left:-20px;border-radius:50%;
  background:radial-gradient(ellipse,rgba(34,211,238,.75),transparent 70%);filter:blur(2px);animation:goliBotThrust 3.2s ease-in-out infinite}
.goli-bot.thinking .goli-bot__glow{background:radial-gradient(ellipse,rgba(167,139,250,.8),transparent 70%)}
.goli-bot.still,.goli-bot.still *{animation:none!important}
.goli-bot__typing span{animation:goliBotDots 1.2s infinite;opacity:.2}
.goli-bot__typing span:nth-child(2){animation-delay:.2s}.goli-bot__typing span:nth-child(3){animation-delay:.4s}
@keyframes goliBotHover{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes goliBotWobble{0%,100%{rotate:-4deg}50%{rotate:4deg}}
@keyframes goliBotThrust{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(.65);opacity:.5}}
@keyframes goliBotAura{0%,100%{transform:scale(.9);opacity:.6}50%{transform:scale(1.15);opacity:1}}
@keyframes goliBotDots{50%{opacity:1}}
`;
