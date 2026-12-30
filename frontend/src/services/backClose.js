import { useEffect, useRef } from 'react';

// "חזרה" של המכשיר (וגם Escape) סוגרת את מה שפתוח, ולא יוצאת מהאפליקציה.
//
// כל חלון, תפריט או מסך משנה קורא ל-useBackClose(open, onClose). הפתוחים
// נערמים, וכל לחיצה סוגרת רק את העליון. כשאין כלום פתוח - חזרה רגילה בין
// הלשוניות (useTabRoute).
//
// - CloseWatcher (כרום ודומיו): המנגנון של הדפדפן לכפתור החזרה. עובד גם
//   לחלון שנפתח לבד, ולא נוגע בהיסטוריה.
// - אנדרואיד בלי CloseWatcher: רשומה בהיסטוריה לכל חלון. סגירה בכפתור
//   הסגירה מסירה אותה, אלא אם בינתיים עברו לכתובת אחרת.
const stack = [];
let nextId = 1;
const hasWatcher = () => typeof window.CloseWatcher === 'function';
const usesHistory = () => !hasWatcher() && /Android/i.test(navigator.userAgent);
const top = () => stack[stack.length - 1];

const closeTop = () => {
  const entry = top();
  if (!entry) return;
  entry.close();
  // לא נסגר (למשל חזרה שלב באשף) - מאזינים שוב ללחיצה הבאה
  setTimeout(() => { if (stack.includes(entry) && !entry.armed) arm(entry); }, 300);
};

let leaving = null; // רשומת היסטוריה של חלון שנסגר הרגע, עוד לפני שהוסרה
let ignorePop = 0;

const arm = (entry) => {
  if (hasWatcher()) {
    try {
      const w = new window.CloseWatcher();
      w.onclose = () => { entry.armed = false; entry.watcher = null; closeTop(); };
      entry.watcher = w;
      entry.armed = true;
    } catch (e) { /* נשארת ההתנהגות הרגילה */ }
  } else if (usesHistory()) {
    const state = { ...window.history.state, backLayer: entry.id };
    if (leaving) { clearTimeout(leaving); leaving = null; window.history.replaceState(state, ''); } else window.history.pushState(state, '');
    entry.armed = true;
  }
};

const disarm = (entry) => {
  if (entry.watcher) { entry.watcher.onclose = null; entry.watcher.destroy(); entry.watcher = null; }
  else if (entry.armed && usesHistory()) {
    leaving = setTimeout(() => {
      leaving = null;
      if (window.history.state?.backLayer === entry.id) { ignorePop += 1; window.history.back(); }
    }, 0);
  }
  entry.armed = false;
};

window.addEventListener('popstate', () => {
  if (ignorePop) { ignorePop -= 1; return; }
  const entry = top();
  if (!entry || !entry.armed || !usesHistory() || window.history.state?.backLayer === entry.id) return;
  entry.armed = false;
  closeTop();
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || !stack.length) return;
  e.preventDefault(); // אחרת גם CloseWatcher מגיב, ונסגרים שניים
  closeTop();
});

export function useBackClose(open, onClose) {
  const fn = useRef(onClose);
  fn.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const entry = { id: nextId++, close: () => fn.current && fn.current(), armed: false, watcher: null };
    stack.push(entry);
    arm(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
      disarm(entry);
    };
  }, [open]);
}
