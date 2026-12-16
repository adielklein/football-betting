import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API_URL } from '../config';
import { toast } from '../services/toast';
import { reducedMotion } from '../services/motion';

// 🤖 רובוגול: גולי מרחף בגרסת רובוט AI, לסוכן של המנהלים (backend/routes/agent.js).
//
// מדברים איתו בשפה חופשית ("תכין את הסופ"ש עם הפרמיירליג", "ארסנל סיטי 3-1").
// הוא עונה ומציע פעולות ככרטיסים; שום דבר לא קורה בלי "אשר". פעולה מאושרת
// רצה מכאן, דרך אותם נתיבים בשרת שהכפתורים הרגילים משתמשים בהם - עם
// ההרשאות של המשתמש. מנהל זוטר מקבל רק את הפעולות שלו, על הליגה שלו בלבד
// (השרת מסנן את הכלים, את ההצעות, ובודק שוב בביצוע).
//
// אחרי פעולה שבוצעה נשלח האירוע 'goli-agent-done', והמסכים טוענים מחדש.
//
// "חי": העיניים מצוירות בקוד מעל התמונה (RoboFace) - ממצמצות, מסתכלות
// לצדדים, נהיות ^ ^ כשמשהו הצליח, וסורקות בסגול כשהוא חושב. מדי פעם הוא
// קופץ, מציץ מקצה המסך, מסתובב או מנופף, ואומר משפט קצר בבועה (ציוץ).
// מי שביקש פחות תנועה מקבל אותו בלי כל זה.

export const AGENT_DONE = 'goli-agent-done';

// הדמות: גולי AI - הכדור עצמו הוא הרובוט, מאותה משפחה של דמויות השחקנים
// (public/avatars, כמו הקוף). לפי מצב: רגיל / חושב. כשיגיע גיליון הבעות
// משלו - מחליפים כאן את הקבצים לכל מצב
const BOT_IMG = { idle: '/avatars/robot.webp', thinking: '/avatars/robot.webp' };
const NEW_WEEK = '{{newWeek}}';

const WELCOME = {
  role: 'model',
  text: 'רובוגול כאן 🤖 מה עושים?',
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
  const [act, setAct] = useState('');      // תנועה חד-פעמית: hop / peek / spin / wave / happy
  const [chirp, setChirp] = useState(''); // משפט בבועה
  const [look, setLook] = useState(0);    // לאן העיניים מסתכלות (-1..1)
  const [mood, setMood] = useState('idle');
  const kb = useKeyboardOffset(open);

  // העתקת תשובה של רובוגול (עם גיבוי לדפדפנים בלי clipboard API)
  const [copied, setCopied] = useState(-1);
  // מוגדל: הפאנל נמתח כמעט עד למעלה (נשמר לשיחה הבאה)
  const [big, setBigState] = useState(!!mem.big);
  const toggleBig = () => setBigState((v) => { mem.big = !v; return !v; });
  const copyText = async (text, i) => {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
        document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove();
      } catch { ok = false; }
    }
    if (ok) { setCopied(i); setTimeout(() => setCopied((c) => (c === i ? -1 : c)), 1600); }
  };

  // שיחה חדשה: חוזרים למצב הראשוני (הודעת הפתיחה, בלי הצעות ובלי זיכרון)
  const resetChat = () => {
    if (busy) return;
    const pending = msgs.some((m) => m.actions?.some((a) => a.state === 'pending'));
    if (pending && !window.confirm('יש הצעות שעוד לא אושרו. להתחיל שיחה חדשה בכל זאת?')) return;
    saved.current = {};
    mem.saved = saved.current;
    setMsgs([WELCOME]);
    setInput('');
    setImage(null);
    setMood('idle');
  };

  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/agent/status`).then((r) => (r.ok ? r.json() : null)).then((s) => { if (alive) setStatus(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, busy, open]);

  // חיים: תנועה אקראית כל כמה שניות, ציוץ פעם בהרבה זמן (רק כשהצ'אט סגור)
  const liveRef = useRef({ open, busy });
  liveRef.current = { open, busy };
  useEffect(() => {
    if (still) return undefined;
    const timers = [];
    const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
    const idle = () => !liveRef.current.open && !liveRef.current.busy;
    const moveLoop = () => later(() => {
      if (idle()) {
        const pick = ACTS[Math.floor(Math.random() * ACTS.length)];
        if (pick === 'look') {
          const dir = Math.random() < 0.5 ? -1 : 1;
          setLook(dir); later(() => setLook(-dir * 0.6), 900); later(() => setLook(0), 1700);
        } else {
          setAct(pick); later(() => setAct(''), 1600);
        }
      }
      moveLoop();
    }, 5000 + Math.random() * 7000);
    let chirps = 0;
    const chirpLoop = (first) => later(() => {
      if (idle() && chirps < MAX_CHIRPS) {
        chirps += 1;
        setChirp(CHIRPS[Math.floor(Math.random() * CHIRPS.length)]);
        setAct('wave'); later(() => setAct(''), 1600);
        later(() => setChirp(''), 4200);
      }
      chirpLoop(false);
    }, first ? 9000 + Math.random() * 6000 : 40000 + Math.random() * 35000);
    moveLoop();
    chirpLoop(true);
    return () => timers.forEach(clearTimeout);
  }, [still]);

  useEffect(() => { setMood(busy ? 'thinking' : 'idle'); }, [busy]);
  const celebrate = () => {
    setMood('happy'); setAct('happy');
    setTimeout(() => { setMood('idle'); setAct(''); }, 1800);
  };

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
      celebrate();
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

  const roleLabel = status.role === 'admin' ? 'מנהל ראשי' : 'מנהל הליגה';
  const canSend = !busy && (input.trim() || image);
  const lastIdx = msgs.length - 1;

  return (
    <>
      <style>{CSS}</style>
      {createPortal(
        <>
          {!open && (
            <div className="rg-dock" style={{ bottom: 'calc(var(--bottom-nav-h, 0px) + 26px + env(safe-area-inset-bottom, 0px))' }}>
              <button type="button" className={`goli-bot${still ? ' still' : ''}${busy ? ' thinking' : ''}`}
                onClick={() => { setChirp(''); setOpen(true); }} aria-label="רובוגול - הסוכן החכם">
                <span className={`goli-bot__act${act ? ` act-${act}` : ''}`}>
                  <span className="goli-bot__glow" aria-hidden="true" />
                  <span className="goli-bot__aura" aria-hidden="true" />
                  <RoboFace size={70} mood={mood} look={look} still={still} />
                  <span className="goli-bot__chip" aria-hidden="true">AI</span>
                </span>
              </button>
              {chirp && (
                <button type="button" className="rg-chirp" onClick={() => { setChirp(''); setOpen(true); }}>{chirp}</button>
              )}
            </div>
          )}

          {open && (
            <>
              <div className="rg-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
              <div className="rg-panel" role="dialog" aria-modal="true" aria-labelledby="rg-title" dir="rtl"
                style={{ bottom: kb ? `${kb + 8}px` : 'calc(var(--bottom-nav-h, 0px) + 14px + env(safe-area-inset-bottom, 0px))', ...(big
                  ? { top: 'calc(env(safe-area-inset-top, 0px) + 12px)', maxHeight: 'none' }
                  : { maxHeight: kb ? `min(50dvh, calc(100dvh - ${kb + 24}px))` : undefined }) }}>
                <div className="rg-head">
                  <div className="rg-ava"><RoboFace size={44} mood={mood} look={busy ? 0 : look} still={still} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div id="rg-title" className="rg-name">רובוגול</div>
                    <div className="rg-status"><i className={busy ? 'busy' : ''} />{busy ? 'מעבד...' : `מחובר · ${roleLabel}`}</div>
                  </div>
                  <button type="button" className="rg-x rg-new" onClick={toggleBig}
                    aria-label={big ? 'הקטנת החלון' : 'הגדלת החלון'} aria-pressed={big} title={big ? 'הקטנה' : 'הגדלה עד למעלה'}>
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d={big ? 'M7 10l5 5 5-5' : 'M7 14l5-5 5 5'} /></svg>
                  </button>
                  {msgs.length > 1 && (
                    <button type="button" className="rg-x rg-new" onClick={resetChat} disabled={busy}
                      aria-label="שיחה חדשה" title="שיחה חדשה - מתחילים מההתחלה">
                      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" /></svg>
                    </button>
                  )}
                  <button type="button" className="rg-x" onClick={() => setOpen(false)} aria-label="סגירה">✕</button>
                </div>

                <div className="rg-list" ref={listRef}>
                  {msgs.map((m, i) => (
                    <div key={i} className={`rg-row ${m.role === 'user' ? 'me' : 'bot'}`}>
                      {m.thumb && <img className="rg-thumb" src={m.thumb} alt="צילום מסך שצורף" />}
                      <div className={`rg-msg ${m.role === 'user' ? 'me' : 'bot'}${i === lastIdx ? ' fresh' : ''}`}>{m.text}</div>
                      {m.role === 'model' && i > 0 && m.text && (
                        <button type="button" className={`rg-copy${copied === i ? ' done' : ''}`} onClick={() => copyText(m.text, i)} aria-label="העתקת התשובה">
                          {copied === i ? '✓ הועתק' : (
                            <><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" strokeWidth="2" /></svg> העתק</>
                          )}
                        </button>
                      )}
                      {m.actions?.map((a) => (
                        <ActionCard key={a.key} a={a} blocked={blocked(a)} onRun={() => run(a)} onReject={() => setAction(a.key, { state: 'rejected' })} />
                      ))}
                      {m.actions?.filter((a) => a.state === 'pending' && !a.danger).length > 1 && (
                        <button type="button" className="rg-btn ok wide" onClick={() => runAll(m.actions)}>⚡ אשר הכל</button>
                      )}
                    </div>
                  ))}
                  {busy && <div className="rg-row bot"><div className="rg-msg bot rg-typing"><span /><span /><span /></div></div>}
                </div>

                {msgs.length === 1 && (
                  <div className="rg-quick">
                    {QUICK.map((q) => <button key={q} type="button" onClick={() => send(q)}>{q}</button>)}
                  </div>
                )}

                {image && (
                  <div className="rg-attach">
                    <img src={image.url} alt="" />
                    <span>צילום מסך מצורף · אפשר לשלוח כמו שהוא</span>
                    <button type="button" onClick={() => setImage(null)} aria-label="הסרת התמונה">✕</button>
                  </div>
                )}

                <form className="rg-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ''; }} />
                  <button type="button" className="rg-round ghost" onClick={() => fileRef.current?.click()} disabled={busy}
                    aria-label="צירוף צילום מסך" title="צילום מסך של רשימת משחקים (למשל מוואטסאפ)">📷</button>
                  <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="מה עושים?" maxLength={600} disabled={busy} />
                  <button type="submit" className="rg-round send" disabled={!canSend} aria-label="שליחה">
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" transform="matrix(-1 0 0 1 24 0)" /></svg>
                  </button>
                </form>
              </div>
            </>
          )}
        </>,
        document.body
      )}
    </>
  );
}

// הפנים: תמונת הרובוט, ומעליה עיניים בקוד (מכסות את העיניים המצוירות).
// המיקום באחוזים מהתמונה (160px): עין שמאל x54-66, ימין x92-104, y70-89
function RoboFace({ size, mood = 'idle', look = 0, still }) {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    if (still) return undefined;
    let t1; let t2;
    const loop = () => {
      t1 = setTimeout(() => {
        setBlink(true);
        t2 = setTimeout(() => setBlink(false), 130);
        loop();
      }, 2200 + Math.random() * 3800);
    };
    loop();
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [still]);
  return (
    <span className={`rf rf--${mood}${blink ? ' blink' : ''}`} style={{ width: size, height: size, '--look': look }} aria-hidden="true">
      <img src={BOT_IMG.idle} alt="" draggable="false" />
      <i className="rf__visor" />
      <i className="rf__eye l" /><i className="rf__eye r" />
    </span>
  );
}

// תנועות אקראיות וציוצים
const ACTS = ['hop', 'look', 'peek', 'spin', 'look', 'wave', 'hop'];
const MAX_CHIRPS = 4;
const CHIRPS = ['ביפ בופ 🤖', 'צריך עזרה עם השבוע הבא?', 'אפשר לשלוח לי צילום מהוואטסאפ 📷', 'בדקתי את 365, הכל מתקתק ⚽', 'משעמם לי... תן לי משימה!', 'סוללה 100% 🔋 מוכן', 'מי לא הימר עדיין? 👀'];

// כשהמקלדת פתוחה (בעיקר אייפון) - כמה היא מכסה מלמטה, כדי שהחלון יעלה מעליה
function useKeyboardOffset(active) {
  const [off, setOff] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) { setOff(0); return undefined; }
    const update = () => setOff(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update); };
  }, [active]);
  return off > 60 ? off : 0;
}

function ActionCard({ a, blocked, onRun, onReject }) {
  const [more, setMore] = useState(false);
  const lines = (a.detail || '').split('\n');
  const long = lines.length > 4;
  const shown = long && !more ? lines.slice(0, 4) : lines;
  const kind = a.danger ? 'danger' : a.state === 'note' ? 'note' : 'go';
  return (
    <div className={`rg-card ${kind} ${a.state}`}>
      <div className="rg-card__title">{a.danger ? '⚠️ ' : a.state === 'note' ? 'ℹ️ ' : '⚡ '}{a.title}</div>
      {a.detail && (
        <div className="rg-card__detail">
          {shown.join('\n')}
          {long && <button type="button" className="rg-link" onClick={() => setMore(!more)}>{more ? 'פחות' : `ועוד ${lines.length - 4}...`}</button>}
        </div>
      )}
      {a.state === 'pending' && (
        <div className="rg-card__btns">
          <button type="button" className={`rg-btn ${a.danger ? 'danger' : 'ok'}`} onClick={onRun} disabled={blocked}>{a.danger ? 'מחק' : 'אשר'}</button>
          <button type="button" className="rg-btn ghost" onClick={onReject}>דחה</button>
          {blocked && <span className="rg-hint">קודם לאשר את פתיחת השבוע</span>}
        </div>
      )}
      {STATE_LABEL[a.state] && (
        <div className={`rg-card__state ${a.state}`}>{STATE_LABEL[a.state]}{a.state === 'error' && a.error ? ` - ${a.error}` : ''}</div>
      )}
    </div>
  );
}

const CSS = `
/* ── הרובוט המרחף ── */
.rg-dock{position:fixed;left:12px;z-index:10400;display:flex;align-items:flex-end;gap:8px;pointer-events:none}
.rg-dock>*{pointer-events:auto}
.goli-bot{position:relative;width:70px;height:70px;border:none;padding:0;background:none;cursor:pointer;
  animation:rgHover 3.2s ease-in-out infinite;-webkit-tap-highlight-color:transparent}
.goli-bot__act{position:absolute;inset:0;display:block}
.goli-bot:active .rf{transform:scale(.92)}
.goli-bot .rf{position:absolute;inset:0;filter:drop-shadow(0 0 6px rgba(34,211,238,.75)) drop-shadow(0 6px 10px rgba(0,0,0,.35));transition:transform .15s}
.goli-bot.thinking .rf{filter:drop-shadow(0 0 8px rgba(167,139,250,.95)) drop-shadow(0 6px 10px rgba(0,0,0,.35))}
.goli-bot__aura{position:absolute;inset:6px;border-radius:50%;background:radial-gradient(circle,rgba(34,211,238,.35),transparent 70%);animation:rgAura 2.4s ease-in-out infinite}
.goli-bot.thinking{animation:rgHover 3.2s ease-in-out infinite,rgWobble .6s ease-in-out infinite}
.goli-bot.thinking .goli-bot__aura{background:radial-gradient(circle,rgba(167,139,250,.45),transparent 70%);animation-duration:.7s}
.goli-bot__chip{position:absolute;bottom:2px;right:-2px;font:900 10px/1 system-ui,sans-serif;letter-spacing:.5px;color:#0b1220;
  background:linear-gradient(135deg,#22d3ee,#a78bfa);padding:3px 5px;border-radius:7px;box-shadow:0 0 8px rgba(34,211,238,.7)}
.goli-bot__glow{position:absolute;left:50%;bottom:-12px;width:40px;height:10px;margin-left:-20px;border-radius:50%;
  background:radial-gradient(ellipse,rgba(34,211,238,.75),transparent 70%);filter:blur(2px);animation:rgThrust 3.2s ease-in-out infinite}
.goli-bot.thinking .goli-bot__glow{background:radial-gradient(ellipse,rgba(167,139,250,.8),transparent 70%)}
.act-hop{animation:rgHop .9s cubic-bezier(.3,.7,.4,1)}
.act-happy{animation:rgHop .7s cubic-bezier(.3,.7,.4,1) 2}
.act-spin{animation:rgSpin 1s ease-in-out}
.act-wave{animation:rgWave 1.2s ease-in-out}
.act-peek{animation:rgPeek 1.6s ease-in-out}
.goli-bot.still,.goli-bot.still *{animation:none!important}

/* ציוץ */
.rg-chirp{margin-bottom:34px;max-width:200px;padding:8px 12px;border-radius:16px 16px 16px 4px;border:1px solid rgba(34,211,238,.45);
  background:rgba(8,15,30,.88);color:#e0f7ff;font:700 13px/1.35 inherit;font-family:inherit;text-align:right;cursor:pointer;
  box-shadow:0 0 14px rgba(34,211,238,.35),0 8px 20px rgba(0,0,0,.3);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  animation:rgChirp 4.2s ease both;transform-origin:left bottom}

/* ── הפנים ── */
.rf{position:relative;display:inline-block;flex:0 0 auto}
.rf img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.rf__visor{position:absolute;left:30.5%;top:41%;width:39%;height:18%;border-radius:40%;background:radial-gradient(ellipse at 50% 45%,#13243f,#0e1c33 70%)}
.rf__eye{position:absolute;top:44.2%;width:8.4%;height:12%;border-radius:40%;background:#5ee7ff;
  box-shadow:0 0 4px #22d3ee,0 0 9px rgba(34,211,238,.8);transform:translateX(calc(var(--look,0) * 45%));transition:transform .25s ease,height .08s,top .08s}
.rf__eye.l{left:33.6%}.rf__eye.r{left:57.4%}
.rf.blink .rf__eye{height:1.6%;top:49.4%}
.rf--thinking .rf__eye{background:#c4b5fd;box-shadow:0 0 4px #a78bfa,0 0 10px rgba(167,139,250,.9);animation:rgScan .9s ease-in-out infinite alternate}
.rf--happy .rf__eye{background:none;box-shadow:none;height:7%;top:46%;border:2.2px solid #5ee7ff;border-bottom:none;border-radius:50% 50% 0 0/100% 100% 0 0;filter:drop-shadow(0 0 3px #22d3ee)}

/* ── חלון השיחה ── */
.rg-scrim{position:fixed;inset:0;z-index:10440;background:rgba(2,6,15,.35);animation:rgFade .2s ease both}
.rg-panel{position:fixed;left:10px;right:10px;z-index:10450;max-width:440px;max-height:min(50dvh,520px);min-height:min(260px,50dvh);display:flex;flex-direction:column;
  border-radius:26px;overflow:hidden;color:#e6f6ff;
  background:linear-gradient(160deg,rgba(14,25,48,.94),rgba(6,11,24,.96));-webkit-backdrop-filter:blur(18px) saturate(1.3);backdrop-filter:blur(18px) saturate(1.3);
  border:1px solid rgba(34,211,238,.35);box-shadow:0 0 0 1px rgba(167,139,250,.15),0 0 30px rgba(34,211,238,.25),0 24px 60px rgba(0,0,0,.55);
  transform-origin:left bottom;animation:rgOpen .32s cubic-bezier(.2,.9,.3,1.15) both}
.rg-panel::before{content:'';position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(120% 60% at 100% 0%,rgba(34,211,238,.12),transparent 60%),radial-gradient(90% 50% at 0% 100%,rgba(167,139,250,.12),transparent 60%),
  repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,transparent 1px 3px)}
.rg-head{position:relative;display:flex;align-items:center;gap:10px;padding:12px 14px 10px;border-bottom:1px solid rgba(34,211,238,.15)}
.rg-head::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,#22d3ee,#a78bfa,transparent);
  background-size:200% 100%;animation:rgSweep 3s linear infinite}
.rg-ava{width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;
  background:radial-gradient(circle,rgba(34,211,238,.22),transparent 70%)}
.rg-name{font-weight:900;font-size:17px;letter-spacing:.3px;background:linear-gradient(90deg,#67e8f9,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent}
.rg-status{font-size:11.5px;color:#94b8cc;display:flex;align-items:center;gap:5px}
.rg-status i{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 6px #34d399}
.rg-status i.busy{background:#a78bfa;box-shadow:0 0 6px #a78bfa;animation:rgBlink .6s infinite}
.rg-new{display:grid;place-items:center;padding:0}.rg-new:disabled{opacity:.4}
.rg-x{width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#cbe7f5;font-size:14px;cursor:pointer}
.rg-list{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;padding:12px 12px 6px;overscroll-behavior:contain}
.rg-row{display:flex;flex-direction:column;margin-bottom:10px}
.rg-row.me{align-items:flex-start}.rg-row.bot{align-items:flex-end}
.rg-msg{max-width:86%;padding:9px 13px;font-size:14.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.rg-msg.bot{border-radius:18px 18px 18px 6px;background:rgba(34,211,238,.08);border:1px solid rgba(34,211,238,.22);color:#e0f7ff}
.rg-msg.me{border-radius:18px 18px 6px 18px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;box-shadow:0 6px 18px rgba(79,70,229,.35)}
.rg-copy{display:inline-flex;align-items:center;gap:4px;margin:3px 4px 0;padding:3px 9px;border-radius:999px;border:1px solid rgba(34,211,238,.2);background:rgba(255,255,255,.04);color:#8fd3ea;font-size:11.5px;cursor:pointer}
.rg-copy.done{color:#34d399;border-color:rgba(52,211,153,.4)}
.rg-msg.fresh{animation:rgIn .28s ease both}
.rg-thumb{max-width:140px;max-height:180px;border-radius:14px;margin-bottom:5px;border:1px solid rgba(255,255,255,.15)}
.rg-typing{display:flex;gap:5px;padding:12px 14px}
.rg-typing span{width:7px;height:7px;border-radius:50%;background:#67e8f9;box-shadow:0 0 6px #22d3ee;animation:rgDot 1s infinite}
.rg-typing span:nth-child(2){animation-delay:.15s}.rg-typing span:nth-child(3){animation-delay:.3s}
.rg-card{width:90%;margin-top:7px;padding:10px 12px;border-radius:16px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);
  border-right:3px solid #22d3ee;animation:rgIn .3s ease both}
.rg-card.danger{border-right-color:#f43f5e;background:rgba(244,63,94,.07)}
.rg-card.note{border-right-color:#64748b}
.rg-card.done{border-right-color:#34d399;box-shadow:0 0 14px rgba(52,211,153,.18)}
.rg-card__title{font-weight:800;font-size:14px;color:#f1faff}
.rg-card.danger .rg-card__title{color:#fda4af}
.rg-card__detail{font-size:12.5px;color:#9fbfd0;white-space:pre-line;margin-top:4px;line-height:1.55}
.rg-card__btns{display:flex;gap:7px;margin-top:9px;align-items:center;flex-wrap:wrap}
.rg-card__state{margin-top:6px;font-size:12.5px;font-weight:800;color:#94a3b8}
.rg-card__state.done{color:#34d399}.rg-card__state.error{color:#fb7185}
.rg-hint{font-size:11.5px;color:#94a3b8}
.rg-link{border:none;background:none;color:#67e8f9;font-weight:800;cursor:pointer;padding:0 4px;font:inherit}
.rg-btn{border:none;border-radius:999px;padding:7px 18px;font-weight:800;font-size:13.5px;cursor:pointer;font-family:inherit;transition:transform .1s,opacity .2s}
.rg-btn:active{transform:scale(.95)}
.rg-btn:disabled{opacity:.4;cursor:default}
.rg-btn.ok{color:#04121f;background:linear-gradient(135deg,#22d3ee,#818cf8);box-shadow:0 0 14px rgba(34,211,238,.45)}
.rg-btn.danger{color:#fff;background:linear-gradient(135deg,#f43f5e,#be123c);box-shadow:0 0 14px rgba(244,63,94,.4)}
.rg-btn.ghost{color:#cbe7f5;background:transparent;border:1px solid rgba(255,255,255,.18)}
.rg-btn.wide{width:90%;margin-top:8px;padding:9px}
.rg-quick{display:flex;gap:7px;overflow-x:auto;padding:4px 12px 8px;scrollbar-width:none}
.rg-quick::-webkit-scrollbar{display:none}
.rg-quick button{flex:0 0 auto;border:1px solid rgba(34,211,238,.35);background:rgba(34,211,238,.07);color:#cdf3ff;border-radius:999px;
  padding:7px 12px;font:700 12.5px inherit;font-family:inherit;cursor:pointer;white-space:nowrap}
.rg-attach{display:flex;align-items:center;gap:9px;margin:0 12px 6px;padding:6px 8px;border-radius:14px;background:rgba(255,255,255,.05);font-size:12px;color:#9fbfd0}
.rg-attach img{width:40px;height:40px;object-fit:cover;border-radius:9px}
.rg-attach span{flex:1}
.rg-attach button{border:none;background:none;color:#cbe7f5;font-size:15px;cursor:pointer}
.rg-input{display:flex;align-items:center;gap:7px;padding:9px 10px calc(10px + env(safe-area-inset-bottom,0px) * 0);border-top:1px solid rgba(255,255,255,.07)}
.rg-input input[type=text],.rg-input input:not([type]){flex:1;min-width:0;height:44px;padding:0 15px;border-radius:999px;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.06);color:#f1faff;font-size:16px;font-family:inherit;outline:none;transition:border-color .2s,box-shadow .2s}
.rg-input input:focus{border-color:rgba(34,211,238,.7);box-shadow:0 0 0 3px rgba(34,211,238,.15)}
.rg-input input::placeholder{color:#7f9db0}
.rg-round{flex:0 0 auto;width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:18px}
.rg-round.ghost{border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05)}
.rg-round.send{border:none;color:#04121f;background:linear-gradient(135deg,#22d3ee,#818cf8);box-shadow:0 0 16px rgba(34,211,238,.5);transition:opacity .2s,transform .1s}
.rg-round.send:disabled{opacity:.35;box-shadow:none}
.rg-round:active{transform:scale(.92)}
@media (prefers-reduced-motion: reduce){.rg-panel,.rg-msg.fresh,.rg-card,.rg-chirp,.rg-head::after{animation:none!important}}

@keyframes rgHover{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes rgWobble{0%,100%{rotate:-4deg}50%{rotate:4deg}}
@keyframes rgThrust{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(.65);opacity:.5}}
@keyframes rgAura{0%,100%{transform:scale(.9);opacity:.6}50%{transform:scale(1.15);opacity:1}}
@keyframes rgHop{0%,100%{transform:translateY(0) scale(1)}15%{transform:translateY(2px) scale(1.08,.9)}45%{transform:translateY(-22px) scale(.95,1.06)}70%{transform:translateY(0) scale(1.06,.94)}85%{transform:translateY(-4px)}}
@keyframes rgSpin{0%{transform:rotate(0)}60%{transform:rotate(380deg)}80%{transform:rotate(350deg)}100%{transform:rotate(360deg)}}
@keyframes rgWave{0%,100%{transform:rotate(0)}20%{transform:rotate(-14deg)}40%{transform:rotate(12deg)}60%{transform:rotate(-10deg)}80%{transform:rotate(6deg)}}
@keyframes rgPeek{0%,100%{transform:translateX(0) rotate(0)}25%{transform:translateX(-85%) rotate(-10deg)}55%{transform:translateX(-62%) rotate(14deg)}70%{transform:translateX(-62%) rotate(8deg)}}
@keyframes rgScan{from{transform:translateX(-45%)}to{transform:translateX(45%)}}
@keyframes rgChirp{0%{opacity:0;transform:scale(.4) translateY(10px)}8%{opacity:1;transform:scale(1.06)}12%{transform:scale(1)}88%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.8) translateY(6px)}}
@keyframes rgOpen{from{opacity:0;transform:scale(.25) translateY(30px)}to{opacity:1;transform:none}}
@keyframes rgFade{from{opacity:0}to{opacity:1}}
@keyframes rgIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes rgSweep{to{background-position:-200% 0}}
@keyframes rgBlink{50%{opacity:.3}}
@keyframes rgDot{0%,100%{transform:translateY(0);opacity:.4}40%{transform:translateY(-5px);opacity:1}}
`;
