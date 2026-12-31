import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useBackClose } from '../services/backClose';
import AgentCharts from './AgentCharts';
import ImageCrop from './ImageCrop';
import { FULL, cropPixels } from '../services/cropBox';
import { createPortal } from 'react-dom';
import { API_URL } from '../config';
import { toast } from '../services/toast';
import { reducedMotion } from '../services/motion';
import Avatar from './Avatar';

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

// מקטין צילום מסך לצד ארוך של 2400px, JPEG - חד מספיק לקריאת טקסט, וקטן לשליחה.
// box - רק החלק הזה (0-1). נחתך מהקובץ המקורי, לפני ההקטנה
const shrinkImage = (file, box) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const c = cropPixels(box || FULL, img.width, img.height);
    const scale = Math.min(1, 2400 / Math.max(c.w, c.h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(c.w * scale));
    canvas.height = Math.max(1, Math.round(c.h * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    resolve({ mime: 'image/jpeg', data: dataUrl.split(',')[1], url: dataUrl });
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
  img.src = url;
});

const STATE_LABEL = { done: '✅ בוצע', error: '⚠️ נכשל', rejected: '✖ נדחה', running: '⏳ מבצע...', expired: '⌛ לא אושר בזמנו' };
const fmtAgo = (d) => {
  const min = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 1) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק'`;
  if (min < 24 * 60) return `לפני ${Math.round(min / 60)} שע'`;
  return new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
};

// סיכום מה קרה להצעות, כדי שבתור הבא הסוכן ידע מה אושר ומה לא
const withOutcome = (m) => {
  const shown = m.charts?.length ? `\n[צורף לתשובה: ${m.charts.map((c) => c.title).join('; ')}]` : '';
  if (!m.actions?.length) return m.text + shown;
  const lines = m.actions.filter((a) => a.steps?.length || a.hasSteps).map((a) => `${a.title} - ${a.state === 'done' ? 'אושר ובוצע' : a.state === 'rejected' ? 'נדחה' : a.state === 'error' ? `נכשל (${a.error || ''})` : a.state === 'expired' ? 'לא אושר' : 'ממתין לאישור'}`);
  return (lines.length ? `${m.text}\n[הצעות: ${lines.join('; ')}]` : m.text) + shown;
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
  // מה רובוגול עושה עכשיו (שורות שמגיעות מהשרת בזמן אמת)
  const [live, setLive] = useState([]);
  const [editing, setEditing] = useState(null); // אינדקס ההודעה שבעריכה
  const abortRef = useRef(null);
  const jobRef = useRef(null); // הבקשה שרצה עכשיו: { rid, ctrl, user, hidden, polling }
  const onVisibility = useRef(null);
  const resumeRef = useRef(null);
  const inputRef = useRef(null);
  const saved = useRef(mem.saved); // מזהים שנוצרו בהצעות קודמות (השבוע החדש)
  const listRef = useRef(null);
  const [cropping, setCropping] = useState(false); // חלון החיתוך פתוח
  const [image, setImage] = useState(null); // { mime, data, url } - צילום מסך לצרף
  const fileRef = useRef(null);
  const still = reducedMotion();
  const [act, setAct] = useState('');      // תנועה חד-פעמית: hop / peek / spin / wave / happy
  const [chirp, setChirp] = useState(''); // משפט בבועה
  // גרירה: הרובוט עובר לאן שגוררים אותו, והמקום נשמר במכשיר
  const [pos, setPos] = useState(() => { try { return JSON.parse(localStorage.getItem(POS_KEY)) || null; } catch { return null; } });
  const drag = useRef(null);
  const dragEnd = useRef(0);
  const onDown = (e) => {
    if (e.button > 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: window.innerHeight - r.bottom, moved: false };
    // תופסים את האצבע מיד: בגרירה מהירה היא יוצאת מהרובוט לפני שזוהתה גרירה
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ }
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    setPos(clampPos({ x: d.ox + dx, y: d.oy - dy }));
  };
  const onUp = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved) {
      e.preventDefault();
      setPos((p) => { const c = clampPos(p); try { localStorage.setItem(POS_KEY, JSON.stringify(c)); } catch { /* */ } return c; });
      dragEnd.current = Date.now();
    }
  };
  useEffect(() => {
    if (!pos) return undefined;
    const fit = () => setPos((p) => (p ? clampPos(p) : p));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [!!pos]); // eslint-disable-line react-hooks/exhaustive-deps
  const resetPos = () => {
    try { localStorage.removeItem(POS_KEY); } catch { /* */ }
    setPos(null);
    setOpen(false);
    toast.success?.('רובוגול חזר למקום 👇');
  };
  useBackClose(open, () => (hist ? setHist(null) : setOpen(false)));
  const tapOpen = () => { if (Date.now() - dragEnd.current < 400) return; setChirp(''); setOpen(true); };
  const [look, setLook] = useState(0);    // לאן העיניים מסתכלות (-1..1)
  const [mood, setMood] = useState('idle');
  const kb = useKeyboardOffset(open);
  const chatId = useRef(mem.chatId || null); // השיחה בשרת (יומן, המשך שיחה)
  const setChatId = (id) => { chatId.current = id || null; mem.chatId = chatId.current; };
  const [hist, setHist] = useState(null); // null = סגור, [] = רשימת שיחות אחרונות
  const [rec, setRec] = useState(null);   // הקלטה: { secs }
  const recRef = useRef(null);
  // יציאה מהמסך באמצע הקלטה: לעצור ולשחרר את המיקרופון בלי לשלוח
  useEffect(() => () => {
    const st = recRef.current;
    if (st) { st.send = false; if (st.mr.state !== 'inactive') st.mr.stop(); }
  }, []);

  // העתקת תשובה של רובוגול (עם גיבוי לדפדפנים בלי clipboard API)
  const [copied, setCopied] = useState(-1);
  const [viz, setViz] = useState(null); // מזהה הגרף שפתוח בחלון התצוגה
  const allCharts = msgs.flatMap((m) => m.charts || []);
  const vizIdx = viz == null ? -1 : Math.max(0, allCharts.findIndex((c) => c.id === viz));
  // "🖼️ להוסיף תמונה" בכרטיס פוש: בוחרים תמונה, והיא נשלחת עם בקשה לצרף אותה
  const addImgRef = useRef(null);
  const addImgFor = useRef(null);
  const addImage = async (file) => {
    const a = addImgFor.current;
    if (!file || !a) return;
    try {
      const pic = await shrinkImage(file);
      setAction(a.key, { state: 'rejected' });
      send(`תוסיף את התמונה הזאת להודעה (${a.title}) ותציע אותה שוב`, undefined, pic);
    } catch { toast.error?.('לא הצלחתי לקרוא את התמונה'); }
  };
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
    setEditing(null);
    const pending = msgs.some((m) => m.actions?.some((a) => a.state === 'pending'));
    if (pending && !window.confirm('יש הצעות שעוד לא אושרו. להתחיל שיחה חדשה בכל זאת?')) return;
    saved.current = {};
    mem.saved = saved.current;
    setChatId(null);
    setHist(null);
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
  }, [msgs, busy, open, live]);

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

  // יציאה מהאפליקציה וחזרה (הפונקציות עצמן מוגדרות למטה, אחרי ה-return)
  useEffect(() => {
    const on = () => onVisibility.current?.();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  useEffect(() => {
    if (status?.allowed && status.enabled) resumeRef.current?.();
  }, [status?.allowed, status?.enabled]);

  // התיבה גדלה עם הטקסט, עד 5 שורות בערך, ואז נגללת
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const h = el.scrollHeight + 2;
    el.style.height = `${Math.min(h, 132)}px`;
    el.style.overflowY = h > 132 ? 'auto' : 'hidden';
  });
  if (!status?.allowed || !status.enabled) return null;

  // צילום מסך (למשל רשימת משחקים מוואטסאפ): מוקטן לפני השליחה
  const pickImage = async (file) => {
    if (!file) return;
    try { const pic = await shrinkImage(file); setImage({ ...pic, file, full: pic.url, box: null }); } catch (e) { toast.error?.('לא הצלחתי לקרוא את התמונה'); }
  };
  // חיתוך מהקובץ המקורי. אפשר לחזור ולשנות, או לחזור לתמונה המלאה
  const applyCrop = async (box) => {
    setCropping(false);
    try { const pic = await shrinkImage(image.file, box); setImage((cur) => cur && { ...cur, ...pic, box }); } catch (e) { toast.error?.('החיתוך לא הצליח'); }
  };

  // עריכת הודעה: ההודעה וכל מה שאחריה מוחלפים בגרסה החדשה
  const startEdit = (i) => {
    const m = msgs[i];
    if (!m || m.role !== 'user' || busy) return;
    setEditing(i);
    setInput(String(m.text || '').replace(/^🎤\s*/, ''));
    setImage(m.pic || null);
    setTimeout(() => inputRef.current?.focus(), 30);
  };
  const cancelEdit = () => { setEditing(null); setInput(''); setImage(null); };

  // עצירה: הבקשה מבוטלת (גם בשרת), ההודעה יורדת מהשיחה וחוזרת לתיבה לשינוי.
  // רק זה עוצר: יציאה מהאפליקציה לא - השרת ממשיך והתשובה נאספת כשחוזרים
  const stop = () => {
    const j = jobRef.current;
    if (!j) return;
    j.user = true;
    fetch(`${API_URL}/agent/jobs/${j.rid}/cancel`, { method: 'POST' }).catch(() => {});
    j.ctrl.abort();
  };

  // התשובה של רובוגול נכנסת לשיחה (מהזרם, או נאספה אחרי חזרה לאפליקציה)
  const modelMsg = (j) => ({ role: 'model', text: j.reply, actions: (j.actions || []).map((a, i) => ({ ...a, key: a.key || `${Date.now()}_${i}`, state: a.steps?.length ? 'pending' : 'note' })), ...(j.charts?.length ? { charts: j.charts } : {}), ...(j.steps?.length ? { steps: j.steps, thinkMs: j.thinkMs } : {}) });
  const applyReply = (j, voice) => {
    if (j.chatId) setChatId(j.chatId);
    setMsgs((cur) => [
      ...(voice ? cur.map((m, i) => (i === cur.length - 1 && m.voice ? { ...m, text: `🎤 ${j.heard || 'הודעה קולית'}` } : m)) : cur),
      modelMsg(j)
    ]);
  };

  // החיבור נותק (יצאת מהאפליקציה): שואלים את השרת על הבקשה עד שיש תשובה.
  // בזמן שהאפליקציה ברקע לא שואלים - מחכים שתחזור
  const waitJob = async (job) => {
    job.polling = true;
    let fails = 0;
    for (;;) {
      if (job.user) throw Object.assign(new Error('נעצר'), { stopped: true });
      if (document.hidden) await new Promise((r) => { const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); r(); } }; document.addEventListener('visibilitychange', on); });
      let res = null;
      try { res = await fetch(`${API_URL}/agent/jobs/${job.rid}`); } catch { /* אין רשת */ }
      if (res && res.status === 404) throw Object.assign(new Error('הבקשה לא הגיעה לשרת או שהשרת הופעל מחדש - אפשר לשלוח שוב'), { server: true });
      const v = res && res.ok ? await res.json().catch(() => null) : null;
      if (v) {
        fails = 0;
        if (v.status === 'done') return v.reply;
        if (v.status === 'error') throw Object.assign(new Error(v.message || 'משהו השתבש'), { server: true });
        if (v.status === 'cancelled') throw Object.assign(new Error('נעצר'), { stopped: true });
        if (!job.user) setLive(v.steps || []);
      } else if (++fails > 60) throw new Error('אין חיבור לשרת - נסה שוב');
      await new Promise((r) => setTimeout(r, 2000));
    }
  };

  const send = async (text, voice, picked) => {
    const pic = picked || image;
    const t = voice ? '🎤 הודעה קולית' : (String(text || '').trim() || (pic ? 'תכין שבוע עם המשחקים מהתמונה' : ''));
    if (!t || busy) return;
    const base = editing != null && editing < msgs.length ? msgs.slice(0, editing) : msgs;
    setEditing(null);
    // התמונה / ההקלטה נשלחות רק עם ההודעה הזו (בהיסטוריה נשאר רק הטקסט)
    const next = [...base, { role: 'user', text: t, ...(pic ? { thumb: pic.url, pic } : {}), ...(voice ? { voice: true } : {}) }];
    setMsgs(next);
    setInput('');
    setImage(null);
    setBusy(true);
    setLive([]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    // מזהה הבקשה: אם החיבור נותק, השרת ממשיך והתשובה נאספת לפיו - גם אחרי
    // שהאפליקציה נסגרה ונפתחה מחדש (נשמר במכשיר עד שהתשובה הגיעה)
    const job = { rid: newRid(), ctrl, user: false, hidden: document.hidden };
    jobRef.current = job;
    savePending({ rid: job.rid, at: Date.now(), voice: !!voice });
    try {
      let j;
      try {
        const r = await fetch(`${API_URL}/agent/chat`, {
        signal: ctrl.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.filter((m) => !m.local).map((m) => ({ role: m.role, text: withOutcome(m) })),
          ...(pic ? { image: { mime: pic.mime, data: pic.data } } : {}),
          ...(voice ? { audio: voice } : {}),
          ...(chatId.current ? { chatId: chatId.current } : {}),
          stream: true,
          rid: job.rid
        })
        });
        j = await readAgentReply(r, (ev) => setLive((cur) => [...cur, ev]));
      } catch (e) {
        // שגיאה אמיתית מהשרת, או עצירה בכפתור - כמו שהן. כל השאר (החיבור
        // נותק כי יצאת מהאפליקציה) - אוספים את התשובה מהשרת
        if (job.user || e.server) throw e;
        j = await waitJob(job);
      }
      applyReply(j, voice);
    } catch (e) {
      if (job.user || e.stopped) {
        setMsgs(base);
        if (voice) toast.info?.('ההקלטה נעצרה - אפשר להקליט או לכתוב מחדש');
        else { setInput(t); setImage(pic); setTimeout(() => inputRef.current?.focus(), 30); }
      } else {
        setMsgs((cur) => [...cur, { role: 'model', text: `🔌 ${e.message}`, local: true }]);
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      if (jobRef.current === job) jobRef.current = null;
      clearPending(job.rid);
      setBusy(false);
      setLive([]);
    }
  };

  const setAction = (key, patch) => {
    setMsgs((cur) => cur.map((m) => (m.actions ? { ...m, actions: m.actions.map((a) => (a.key === key ? { ...a, ...patch } : a)) } : m)));
    // ליומן: מה קרה להצעה
    if (chatId.current && ['done', 'error', 'rejected'].includes(patch.state)) {
      fetch(`${API_URL}/agent/chats/${chatId.current}/action`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, state: patch.state, error: patch.error })
      }).catch(() => {});
    }
  };

  // ── שיחות אחרונות ──
  const openHistory = async () => {
    if (hist) { setHist(null); return; }
    setHist('loading');
    try {
      const r = await fetch(`${API_URL}/agent/chats`);
      setHist(r.ok ? await r.json() : []);
    } catch { setHist([]); }
  };
  const loadChat = async (id) => {
    setEditing(null);
    try {
      const r = await fetch(`${API_URL}/agent/chats/${id}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'לא נמצא');
      // הצעות שלא אושרו בשיחה ישנה לא מבצעים (אולי כבר לא רלוונטיות)
      const loaded = (j.messages || []).map((m) => ({
        role: m.role, text: m.text, ...(m.voice ? { voice: true } : {}),
        ...(m.actions?.length ? { actions: m.actions.map((a) => ({ ...a, state: a.state === 'pending' ? 'expired' : a.state })) } : {}),
        ...(m.charts?.length ? { charts: m.charts } : {}),
        ...(m.steps?.length ? { steps: m.steps, thinkMs: m.thinkMs } : {})
      }));
      saved.current = {}; mem.saved = saved.current;
      setChatId(String(j.id));
      setMsgs([WELCOME, ...loaded]);
      setHist(null);
    } catch (e) { toast.error?.(e.message); }
  };

  // ── הודעה קולית ──
  const startRec = async () => {
    if (busy || rec) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') { toast.error?.('הדפדפן לא תומך בהקלטה'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { toast.error?.('אין גישה למיקרופון - צריך לאשר בהגדרות'); return; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((t) => window.MediaRecorder.isTypeSupported?.(t));
    const mr = new window.MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks = [];
    const started = Date.now();
    const state = { mr, stream, chunks, send: false, timer: null };
    recRef.current = state;
    mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    mr.onstop = async () => {
      clearInterval(state.timer);
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      setRec(null);
      if (!state.send) return;
      const blob = new Blob(chunks, { type: mr.mimeType || type || 'audio/webm' });
      if (blob.size < 1500 || Date.now() - started < 700) { toast.error?.('ההקלטה קצרה מדי'); return; }
      const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });
      send('', { mime: blob.type, data });
    };
    mr.start();
    setRec({ secs: 0 });
    state.timer = setInterval(() => {
      const secs = Math.floor((Date.now() - started) / 1000);
      setRec({ secs });
      if (secs >= 60) stopRec(true); // עד דקה
    }, 250);
  };
  const stopRec = (andSend) => {
    const st = recRef.current;
    if (!st) return;
    st.send = andSend;
    if (st.mr.state !== 'inactive') st.mr.stop();
  };

  // יציאה מהאפליקציה באמצע:
  // - הקלטה: נשלחת עם מה שהוקלט עד עכשיו (הטלפון ממילא עוצר את המיקרופון ברקע)
  // - בקשה: כשחוזרים, מפסיקים לחכות לחיבור הישן (שאולי מת בשקט) ואוספים
  //   את התשובה מהשרת
  onVisibility.current = () => {
    const j = jobRef.current;
    if (document.hidden) {
      if (j) j.hidden = true;
      if (recRef.current) stopRec(true);
      return;
    }
    if (j && j.hidden && !j.user && !j.polling) j.ctrl.abort();
  };
  // האפליקציה נסגרה לגמרי בזמן שרובוגול עבד: בפתיחה הבאה אוספים את התשובה
  resumeRef.current = () => {
    const p = readPending();
    if (!p || jobRef.current) return;
    const job = { rid: p.rid, ctrl: new AbortController(), user: false, hidden: false };
    jobRef.current = job;
    setBusy(true);
    (async () => {
      try {
        const j = await waitJob(job);
        // השיחה נשמרה בשרת עם ההודעה שלך - טוענים אותה, והתשובה הטרייה
        // (עם ההצעות פעילות) במקום הגרסה השמורה שלה
        let loaded = null;
        if (j.chatId) {
          const r = await fetch(`${API_URL}/agent/chats/${j.chatId}`).catch(() => null);
          const c = r && r.ok ? await r.json().catch(() => null) : null;
          if (c?.messages?.length) loaded = c.messages.slice(0, -1).map((m) => ({ role: m.role, text: m.text, ...(m.voice ? { voice: true } : {}), ...(m.charts?.length ? { charts: m.charts } : {}) }));
        }
        if (j.chatId) setChatId(j.chatId);
        setMsgs((cur) => [...(loaded ? [WELCOME, ...loaded] : cur), modelMsg(j)]);
        setOpen(true);
      } catch (e) {
        if (!e.stopped) setMsgs((cur) => [...cur, { role: 'model', text: `🔌 ${e.message}`, local: true }]);
      } finally {
        if (jobRef.current === job) jobRef.current = null;
        clearPending(job.rid);
        setBusy(false);
        setLive([]);
      }
    })();
  };

  const needsNewWeek = (a) => JSON.stringify(a.steps || []).includes(NEW_WEEK);
  const blocked = (a) => needsNewWeek(a) && !saved.current.newWeek;

  const run = async (a) => {
    if (a.state !== 'pending' || blocked(a)) return;
    if (a.danger && !window.confirm(`${a.title}?\n${a.detail || ''}${a.undo ? '' : '\n\nאי אפשר לבטל את זה.'}`)) return;
    setAction(a.key, { state: 'running' });
    try {
      const carried = {}; // רשימה מהתשובה של צעד אחד לצעד הבא (המשחקים שהתעדכנו)
      for (const raw of a.steps) {
        const step = JSON.parse(JSON.stringify(raw).split(NEW_WEEK).join(saved.current.newWeek || '').replace(/"\{\{(\w+)\}\}"/g, (_, k) => JSON.stringify(carried[k] || [])));
        const r = await fetch(`${API_URL}${step.path}`, {
          method: step.method,
          headers: { 'Content-Type': 'application/json' },
          ...(step.body ? { body: JSON.stringify(step.body) } : {})
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.message || `שגיאה ${r.status}`);
        if (step.carry) carried[step.carry] = j[step.carry];
        if (step.saveAs && j._id) saved.current[step.saveAs] = j._id;
        // גולי של משתמש השתנה - הדמויות שבזיכרון מתעדכנות מיד (Avatar.js)
        const uid = step.path.match(/^\/auth\/users\/([^/]+)\/profile$/)?.[1];
        if (uid && step.body?.avatar !== undefined) window.dispatchEvent(new CustomEvent('avatar-changed', { detail: { userId: uid, name: j.name, avatar: j.avatar ?? step.body.avatar } }));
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
            <div className={`rg-dock${pos && pos.x + BOT / 2 > window.innerWidth / 2 ? ' right' : ''}`}
              style={pos
                ? (pos.x + BOT / 2 > window.innerWidth / 2
                  ? { bottom: pos.y, right: window.innerWidth - pos.x - BOT, left: 'auto' }
                  : { bottom: pos.y, left: pos.x })
                : { bottom: 'calc(var(--bottom-nav-h, 0px) + 26px + env(safe-area-inset-bottom, 0px))' }}>
              <button type="button" className={`goli-bot${still ? ' still' : ''}${busy ? ' thinking' : ''}`}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}
                onClick={tapOpen} aria-label="רובוגול - הסוכן החכם (אפשר לגרור)">
                <span className={`goli-bot__act${act ? ` act-${act}` : ''}`}>
                  <span className="goli-bot__glow" aria-hidden="true" />
                  <span className="goli-bot__aura" aria-hidden="true" />
                  <RoboFace size={70} mood={mood} look={look} still={still} />
                  <span className="goli-bot__chip" aria-hidden="true">AI</span>
                </span>
              </button>
              {chirp && (
                <button type="button" className="rg-chirp" onClick={tapOpen}>{chirp}</button>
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
                  {allCharts.length > 0 && (
                    <button type="button" className="rg-x rg-new" onClick={() => setViz(allCharts[allCharts.length - 1].id)}
                      aria-label="חלון התצוגה - גרפים וטבלאות" title="חלון התצוגה - הגרפים מהשיחה">
                      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 20h16" /><path d="M7 16v-5M12 16V6M17 16v-8" /></g></svg>
                    </button>
                  )}
                  <button type="button" className={`rg-x rg-new${hist ? ' on' : ''}`} onClick={openHistory} disabled={busy}
                    aria-label="שיחות אחרונות" aria-pressed={!!hist} title="שיחות אחרונות - להמשיך מאיפה שעצרנו">
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></g></svg>
                  </button>
                  {msgs.length > 1 && (
                    <button type="button" className="rg-x rg-new" onClick={resetChat} disabled={busy}
                      aria-label="שיחה חדשה" title="שיחה חדשה - מתחילים מההתחלה">
                      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" /></svg>
                    </button>
                  )}
                  {pos && (
                    <button type="button" className="rg-x rg-new" onClick={resetPos}
                      aria-label="החזרת רובוגול למקום המקורי" title="החזרת רובוגול למקום המקורי (בפינה למטה)">
                      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19L17 7" /><path d="M5 11v8h8" /></g></svg>
                    </button>
                  )}
                  <button type="button" className="rg-x" onClick={() => setOpen(false)} aria-label="סגירה">✕</button>
                </div>

                {hist && (
                  <div className="rg-hist">
                    <div className="rg-hist__title">שיחות אחרונות</div>
                    {hist === 'loading' ? <div className="rg-hist__empty">טוען...</div>
                      : !hist.length ? <div className="rg-hist__empty">עוד אין שיחות שמורות</div>
                        : hist.map((h) => (
                          <button key={h.id} type="button" className={`rg-hist__item${String(h.id) === chatId.current ? ' cur' : ''}`} onClick={() => loadChat(h.id)}>
                            <span className="t">{h.title || 'שיחה'}</span>
                            <span className="d">{fmtAgo(h.updatedAt)} · {Math.ceil((h.count || 0) / 2)} הודעות{String(h.id) === chatId.current ? ' · השיחה הנוכחית' : ''}</span>
                          </button>
                        ))}
                  </div>
                )}

                <div className="rg-list" ref={listRef} style={hist ? { display: 'none' } : undefined}>
                  {msgs.map((m, i) => (
                    <div key={i} className={`rg-row ${m.role === 'user' ? 'me' : 'bot'}`}>
                      {m.thumb && <img className="rg-thumb" src={m.thumb} alt="צילום מסך שצורף" />}
                      {m.steps?.length > 0 && <ThinkLog steps={m.steps} ms={m.thinkMs} />}
                      <div className={`rg-msg ${m.role === 'user' ? 'me' : 'bot'}${i === lastIdx ? ' fresh' : ''}`}>{m.text}</div>
                      {m.role === 'user' && !busy && (
                        <button type="button" className={`rg-copy rg-edit${editing === i ? ' done' : ''}`} onClick={() => startEdit(i)} aria-label="עריכת ההודעה">
                          <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg> עריכה
                        </button>
                      )}
                      {m.role === 'model' && i > 0 && m.text && (
                        <button type="button" className={`rg-copy${copied === i ? ' done' : ''}`} onClick={() => copyText(m.text, i)} aria-label="העתקת התשובה">
                          {copied === i ? '✓ הועתק' : (
                            <><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" strokeWidth="2" /></svg> העתק</>
                          )}
                        </button>
                      )}
                      {m.charts?.map((c) => (
                        <button key={c.id} type="button" className="rg-chart" onClick={() => setViz(c.id)}>
                          <span aria-hidden="true">{c.kind === 'table' ? '🔢' : c.kind === 'pie' ? '🍩' : c.kind === 'line' ? '📈' : '📊'}</span>
                          <b>{c.title}</b><i>פתיחה ↗</i>
                        </button>
                      ))}
                      {m.actions?.map((a) => (
                        <ActionCard key={a.key} a={a} blocked={blocked(a)} onRun={() => run(a)} onReject={() => setAction(a.key, { state: 'rejected' })}
                          onAddImage={a.askImage && !busy ? () => { addImgFor.current = a; addImgRef.current?.click(); } : null} />
                      ))}
                      {m.actions?.filter((a) => a.state === 'pending' && !a.danger).length > 1 && (
                        <button type="button" className="rg-btn ok wide" onClick={() => runAll(m.actions)}>⚡ אשר הכל</button>
                      )}
                    </div>
                  ))}
                  {busy && <div className="rg-row bot"><LiveThinking items={live} /></div>}
                </div>

                {msgs.length === 1 && (
                  <div className="rg-quick">
                    {QUICK.map((q) => <button key={q} type="button" onClick={() => send(q)}>{q}</button>)}
                  </div>
                )}

                {image && (
                  <div className="rg-attach">
                    <img src={image.url} alt="" onClick={() => setCropping(true)} />
                    <span>{image.box ? 'החלק שנבחר מצורף' : 'צילום מסך מצורף'} · לשלוח, לכתוב או להקליט 🎤</span>
                    <button type="button" className="rg-crop" onClick={() => setCropping(true)}>✂️ {image.box ? 'שינוי' : 'חיתוך'}</button>
                    <button type="button" onClick={() => setImage(null)} aria-label="הסרת התמונה">✕</button>
                  </div>
                )}

                {rec ? (
                  <div className="rg-input rg-rec" role="status">
                    <button type="button" className="rg-round ghost" onClick={() => stopRec(false)} aria-label="ביטול ההקלטה">✕</button>
                    <div className="rg-rec__bar"><i />מקליט... {Math.floor(rec.secs / 60)}:{String(rec.secs % 60).padStart(2, '0')}<span>עד דקה</span></div>
                    <button type="button" className="rg-round send" onClick={() => stopRec(true)} aria-label="שליחת ההקלטה">
                      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" transform="matrix(-1 0 0 1 24 0)" /></svg>
                    </button>
                  </div>
                ) : (<>
                {editing != null && !busy && (
                  <div className="rg-editbar">
                    <span>✏️ עורך הודעה - מה שאחריה יוחלף בתשובה חדשה</span>
                    <button type="button" onClick={cancelEdit}>ביטול</button>
                  </div>
                )}
                <form className="rg-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = ''; }} />
                  <input ref={addImgRef} type="file" accept="image/*" hidden onChange={(e) => { addImage(e.target.files?.[0]); e.target.value = ''; }} />
                  <button type="button" className="rg-round ghost" onClick={() => fileRef.current?.click()} disabled={busy}
                    aria-label="צירוף צילום מסך" title="צילום מסך של רשימת משחקים (למשל מוואטסאפ)">📷</button>
                  {/* אנטר = שורה חדשה. שולחים רק מהכפתור */}
                  <textarea ref={inputRef} rows={1} enterKeyHint="enter" aria-label="הודעה לרובוגול" value={input} onChange={(e) => setInput(e.target.value)} placeholder={editing != null ? 'ההודעה המתוקנת' : 'מה עושים?'} maxLength={600} disabled={busy} />
                  {busy && (
                    <button type="button" className="rg-round stop" onClick={stop} aria-label="עצירה" title="עצירה - ההודעה תחזור לתיבה לשינוי">
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" /></svg>
                    </button>
                  )}
                  {/* מיקרופון כשאין טקסט - גם עם צילום מסך מצורף (התמונה נשלחת עם ההקלטה) */}
                  {!busy && !input.trim() && (
                    <button type="button" className={`rg-round ${image ? 'ghost' : 'send'} mic`} onClick={startRec} disabled={busy} aria-label="הודעה קולית" title="הודעה קולית">
                      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></g></svg>
                    </button>
                  )}
                  {!busy && (input.trim() || image) && (
                    <button type="submit" className="rg-round send" disabled={!canSend} aria-label="שליחה">
                      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" transform="matrix(-1 0 0 1 24 0)" /></svg>
                    </button>
                  )}
                </form>
                </>)}
              </div>
            </>
          )}
          {open && cropping && image && <ImageCrop url={image.full} start={image.box} onDone={applyCrop} onClose={() => setCropping(false)} />}
          {open && vizIdx >= 0 && allCharts.length > 0 && (
            <AgentCharts charts={allCharts} index={vizIdx} onIndex={(i) => setViz(allCharts[i]?.id ?? null)} onClose={() => setViz(null)} />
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

// התשובה של /agent/chat: עם stream השרת שולח שורות NDJSON - step/thought בדרך,
// ובסוף done (התשובה) או error. שגיאה לפני שהזרם התחיל מגיעה כ-JSON רגיל
// בקשה שעוד לא הגיעה תשובה עליה, במכשיר - כדי לאסוף אותה גם אחרי שהאפליקציה
// נסגרה. רבע שעה ואחר כך נשכחת
const PENDING_KEY = 'robogol_pending';
export const newRid = () => (window.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
const savePending = (p) => { try { localStorage.setItem(PENDING_KEY, JSON.stringify(p)); } catch { /* */ } };
const clearPending = (rid) => { try { const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); if (!p || p.rid === rid) localStorage.removeItem(PENDING_KEY); } catch { /* */ } };
const readPending = () => {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    if (p?.rid && Date.now() - p.at < 15 * 60 * 1000) return p;
    localStorage.removeItem(PENDING_KEY);
  } catch { /* */ }
  return null;
};

export async function readAgentReply(r, onEvent) {
  const type = r.headers?.get?.('content-type') || '';
  if (!r.ok || !type.includes('ndjson') || !r.body?.getReader) {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.message || 'משהו השתבש'), { server: true });
    return j;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let done = null;
  const handle = (line) => {
    if (!line.trim()) return;
    let ev;
    try { ev = JSON.parse(line); } catch { return; }
    if (ev.type === 'done') done = ev;
    else if (ev.type === 'error') throw Object.assign(new Error(ev.message || 'משהו השתבש'), { server: true });
    else if (ev.text) onEvent({ type: ev.type, text: ev.text });
  };
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, nl)); buf = buf.slice(nl + 1); }
  }
  handle(buf + dec.decode());
  if (!done) throw new Error('החיבור נקטע לפני התשובה, נסה שוב');
  return done;
}

const secs = (ms) => Math.max(1, Math.round((ms || 0) / 1000));

// בזמן שרובוגול עובד: מה הוא עושה ומה הוא חושב, שורה אחרי שורה
function LiveThinking({ items }) {
  const [t0] = useState(() => Date.now());
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(id); }, []);
  const shown = items.slice(-7);
  return (
    <div className="rg-think live" role="status" aria-live="polite">
      <div className="rg-think__h"><span className="rg-think__spin" aria-hidden="true" />חושב · {secs(Date.now() - t0)} שנ׳</div>
      {shown.length === 0 ? <div className="rg-typing"><span /><span /><span /></div> : (
        <ul>
          {shown.map((x, k) => (
            <li key={items.length - shown.length + k} className={`${x.type}${k === shown.length - 1 ? ' now' : ''}`}>{x.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// אחרי התשובה: "חשב 12 שניות" - לחיצה פותחת את כל מה שעשה בדרך
function ThinkLog({ steps, ms }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rg-think done${open ? ' open' : ''}`}>
      <button type="button" className="rg-think__h" onClick={() => setOpen(!open)} aria-expanded={open}>
        💭 {ms ? `חשב ${secs(ms)} שניות` : 'מה חשבתי'} <i aria-hidden="true">{open ? '▴' : '▾'}</i>
      </button>
      {open && (
        <ul>
          {steps.map((x, k) => {
            const thought = x.startsWith('💭 ');
            return <li key={k} className={thought ? 'thought' : 'step'}>{thought ? x.slice(3) : x}</li>;
          })}
        </ul>
      )}
    </div>
  );
}

function ActionCard({ a, blocked, onRun, onReject, onAddImage }) {
  const [more, setMore] = useState(false);
  const lines = (a.detail || '').split('\n');
  const long = lines.length > 4;
  const shown = long && !more ? lines.slice(0, 4) : lines;
  const kind = a.danger ? 'danger' : a.state === 'note' ? 'note' : 'go';
  return (
    <div className={`rg-card ${kind} ${a.state}`}>
      <div className="rg-card__title">{a.danger ? '⚠️ ' : a.state === 'note' ? 'ℹ️ ' : '⚡ '}{a.title}</div>
      {a.image && <img className="rg-card__img" src={a.image} alt="התמונה שתצורף להודעה" />}
      {a.avatar && <div className="rg-card__av"><Avatar id={a.avatar} size={64} /></div>}
      {a.detail && (
        <div className="rg-card__detail">
          {shown.join('\n')}
          {long && <button type="button" className="rg-link" onClick={() => setMore(!more)}>{more ? 'פחות' : `ועוד ${lines.length - 4}...`}</button>}
        </div>
      )}
      {a.state === 'pending' && (
        <div className="rg-card__btns">
          <button type="button" className={`rg-btn ${a.danger ? 'danger' : 'ok'}`} onClick={onRun} disabled={blocked}>{a.button || (a.danger ? 'מחק' : 'אשר')}</button>
          <button type="button" className="rg-btn ghost" onClick={onReject}>דחה</button>
          {onAddImage && <button type="button" className="rg-btn ghost" onClick={onAddImage}>🖼️ להוסיף תמונה</button>}
          {blocked && <span className="rg-hint">קודם לאשר את פתיחת השבוע</span>}
        </div>
      )}
      {STATE_LABEL[a.state] && (
        <div className={`rg-card__state ${a.state}`}>{STATE_LABEL[a.state]}{a.state === 'error' && a.error ? ` - ${a.error}` : ''}</div>
      )}
    </div>
  );
}

const POS_KEY = 'robogol_pos';
const BOT = 70;
// בתוך המסך, ולא מתחת לסרגל התחתון
const clampPos = (p) => {
  if (!p) return p;
  const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h')) || 0;
  return {
    x: Math.round(Math.min(Math.max(p.x, 4), window.innerWidth - BOT - 4)),
    y: Math.round(Math.min(Math.max(p.y, nav + 8), window.innerHeight - BOT - 60))
  };
};

const CSS = `
/* ── הרובוט המרחף ── */
.rg-dock{position:fixed;left:12px;z-index:10400;display:flex;align-items:flex-end;gap:8px;pointer-events:none;direction:ltr}
.rg-dock.right{direction:rtl}
.rg-dock .rg-chirp{direction:rtl}
.rg-dock.right .rg-chirp{transform-origin:right bottom;border-radius:16px 16px 4px 16px}
.rg-dock>*{pointer-events:auto}
.goli-bot{position:relative;width:70px;height:70px;border:none;padding:0;background:none;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;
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
.rg-head{position:relative;display:flex;align-items:center;gap:7px;padding:12px 14px 10px;border-bottom:1px solid rgba(34,211,238,.15)}
.rg-head::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,#22d3ee,#a78bfa,transparent);
  background-size:200% 100%;animation:rgSweep 3s linear infinite}
.rg-ava{width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;
  background:radial-gradient(circle,rgba(34,211,238,.22),transparent 70%)}
.rg-name{font-weight:900;font-size:17px;letter-spacing:.3px;background:linear-gradient(90deg,#67e8f9,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent}
.rg-status{font-size:11.5px;color:#94b8cc;display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden}
.rg-status i{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 6px #34d399}
.rg-status i.busy{background:#a78bfa;box-shadow:0 0 6px #a78bfa;animation:rgBlink .6s infinite}
.rg-new{display:grid;place-items:center;padding:0}.rg-new:disabled{opacity:.4}.rg-new.on{background:rgba(34,211,238,.18);border-color:rgba(34,211,238,.5)}
.rg-hist{flex:1;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:7px;min-height:120px}
.rg-hist__title{font-size:12px;color:#7fb4c8;font-weight:700;margin-bottom:2px}
.rg-hist__empty{color:#9fbfd0;font-size:13px;padding:14px 2px}
.rg-hist__item{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:right;padding:10px 12px;border-radius:14px;border:1px solid rgba(34,211,238,.18);background:rgba(255,255,255,.04);color:#e0f7ff;cursor:pointer}
.rg-hist__item.cur{border-color:rgba(34,211,238,.55);background:rgba(34,211,238,.1)}
.rg-hist__item .t{font-size:14px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-hist__item .d{font-size:11.5px;color:#8fb3c4}
.rg-rec__bar{flex:1;display:flex;align-items:center;gap:8px;height:44px;padding:0 14px;border-radius:999px;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.35);color:#fecaca;font-size:14px;font-variant-numeric:tabular-nums}
.rg-rec__bar i{width:10px;height:10px;border-radius:50%;background:#ef4444;box-shadow:0 0 10px #ef4444;animation:rgRec 1s ease-in-out infinite}
.rg-rec__bar span{margin-inline-start:auto;font-size:11px;color:#fca5a5;opacity:.8}
@keyframes rgRec{50%{opacity:.25}}
.rg-x{flex:0 0 auto;width:32px;height:32px;border-radius:50%;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#cbe7f5;font-size:14px;cursor:pointer}
.rg-list{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;padding:12px 12px 6px;overscroll-behavior:contain}
.rg-row{display:flex;flex-direction:column;margin-bottom:10px}
.rg-row.me{align-items:flex-start}.rg-row.bot{align-items:flex-end}
.rg-msg{max-width:86%;padding:9px 13px;font-size:14.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.rg-msg.bot{border-radius:18px 18px 18px 6px;background:rgba(34,211,238,.08);border:1px solid rgba(34,211,238,.22);color:#e0f7ff}
.rg-msg.me{border-radius:18px 18px 6px 18px;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;box-shadow:0 6px 18px rgba(79,70,229,.35)}
.rg-card__av{display:flex;justify-content:center;margin:6px 0 2px}
.rg-card__img{display:block;width:100%;max-height:180px;object-fit:cover;border-radius:12px;margin:6px 0 4px;border:1px solid rgba(255,255,255,.12)}
.rg-copy{display:inline-flex;align-items:center;gap:4px;margin:3px 4px 0;padding:3px 9px;border-radius:999px;border:1px solid rgba(34,211,238,.2);background:rgba(255,255,255,.04);color:#8fd3ea;font-size:11.5px;cursor:pointer}
.rg-editbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 12px;border-top:1px solid rgba(34,211,238,.18);background:rgba(34,211,238,.07);color:#8fd3ea;font-size:12px;font-weight:700}
.rg-editbar button{border:none;background:none;color:#fda4af;font:inherit;cursor:pointer;padding:2px 4px}
.rg-round.stop{background:rgba(244,63,94,.18);color:#fda4af;border:1px solid rgba(244,63,94,.45)}
.rg-copy.done{color:#34d399;border-color:rgba(52,211,153,.4)}
.rg-msg.fresh{animation:rgIn .28s ease both}
.rg-thumb{max-width:140px;max-height:180px;border-radius:14px;margin-bottom:5px;border:1px solid rgba(255,255,255,.15)}
.rg-typing{display:flex;gap:5px;padding:12px 14px}
.rg-think{max-width:86%;min-width:180px;border-radius:16px 16px 16px 6px;background:rgba(167,139,250,.07);border:1px dashed rgba(167,139,250,.35);color:#cfc4ff;font-size:12.5px;line-height:1.5}
.rg-think.done{min-width:0;margin-bottom:4px;background:none;border:none}
.rg-think.done.open{background:rgba(167,139,250,.06);border:1px dashed rgba(167,139,250,.28);border-radius:14px}
.rg-think__h{display:flex;align-items:center;gap:7px;padding:8px 12px 4px;font-weight:800;color:#c4b5fd;font-size:12.5px}
button.rg-think__h{border:none;background:none;font:inherit;font-weight:700;color:#a99bdc;cursor:pointer;padding:2px 6px}
.rg-think__h i{font-style:normal;font-size:10px}
.rg-think__spin{width:11px;height:11px;border-radius:50%;border:2px solid rgba(196,181,253,.3);border-top-color:#c4b5fd;animation:rgSpin .8s linear infinite}
@keyframes rgSpin{to{transform:rotate(360deg)}}
.rg-think ul{list-style:none;margin:0;padding:2px 12px 9px}
.rg-think li{position:relative;padding:2px 14px 2px 0;color:#9f93cc}
.rg-think li::before{content:'';position:absolute;right:2px;top:.72em;width:5px;height:5px;border-radius:50%;background:#6d5fa8}
.rg-think li.thought{font-style:italic;color:#b9aef0}
.rg-think li.thought::before{content:'💭';background:none;width:auto;height:auto;top:2px;right:-3px;font-size:10px;font-style:normal}
.rg-think li.now{color:#ede9fe;animation:rgIn .25s ease both}
.rg-think.live li.now::after{content:'…';animation:rgBlink 1s infinite}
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
.rg-chart{display:flex;align-items:center;gap:8px;width:90%;margin-top:7px;padding:10px 12px;border-radius:14px;cursor:pointer;font-family:inherit;text-align:right;
  background:linear-gradient(135deg,rgba(34,211,238,.12),rgba(129,140,248,.12));border:1px solid rgba(34,211,238,.4);color:#e0f7ff}
.rg-chart span{font-size:20px}.rg-chart b{flex:1;min-width:0;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rg-chart i{font-style:normal;font-size:12px;font-weight:700;color:#67e8f9;white-space:nowrap}
.rg-btn.wide{width:90%;margin-top:8px;padding:9px}
.rg-quick{display:flex;gap:7px;overflow-x:auto;padding:4px 12px 8px;scrollbar-width:none}
.rg-quick::-webkit-scrollbar{display:none}
.rg-quick button{flex:0 0 auto;border:1px solid rgba(34,211,238,.35);background:rgba(34,211,238,.07);color:#cdf3ff;border-radius:999px;
  padding:7px 12px;font:700 12.5px inherit;font-family:inherit;cursor:pointer;white-space:nowrap}
.rg-attach{display:flex;align-items:center;gap:9px;margin:0 12px 6px;padding:6px 8px;border-radius:14px;background:rgba(255,255,255,.05);font-size:12px;color:#9fbfd0}
.rg-attach img{width:40px;height:40px;object-fit:cover;border-radius:9px}
.rg-attach span{flex:1}
.rg-attach button{border:none;background:none;color:#cbe7f5;font-size:15px;cursor:pointer}
.rg-attach button.rg-crop{border:1px solid rgba(34,211,238,.45);background:rgba(34,211,238,.12);border-radius:999px;padding:7px 12px;min-height:36px;font:800 13px/1 inherit;font-family:inherit;white-space:nowrap}
.rg-input{display:flex;align-items:flex-end;gap:7px;padding:9px 10px calc(10px + env(safe-area-inset-bottom,0px) * 0);border-top:1px solid rgba(255,255,255,.07)}
.rg-input textarea{flex:1;min-width:0;min-height:44px;margin:0;padding:10px 15px;box-sizing:border-box;resize:none;display:block;line-height:1.4;font-family:inherit;border-radius:22px;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.06);color:#f1faff;font-size:16px;font-family:inherit;outline:none;transition:border-color .2s,box-shadow .2s}
.rg-input textarea:focus{border-color:rgba(34,211,238,.7);box-shadow:0 0 0 3px rgba(34,211,238,.15)}
.rg-input textarea::placeholder{color:#7f9db0}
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
