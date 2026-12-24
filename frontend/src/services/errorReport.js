// 🐞 דיווח תקלות לשרת (backend/services/clientErrors.js), כדי שהמנהל יראה
// מה נשבר אצל משתמשים - למכשירים שלהם אין לנו גישה.
// מאמץ מינימלי ולעולם לא זורק. אותה תקלה נשלחת פעם אחת בדקה, ועד 20
// דיווחים לכל פתיחה של האפליקציה, כדי שלולאה של שגיאות לא תציף את השרת.
import { API_URL } from '../config';

const sent = new Map();
let total = 0;
const MAX_PER_SESSION = 20;

const commit = () => {
  try { return document.querySelector('meta[name="app-commit"]')?.content || ''; } catch (e) { return ''; }
};

// רעש שאינו תקלה: הדפדפן מדווח עליו בלי שמשהו נשבר למשתמש
const NOISE = [
  /ResizeObserver loop/i,
  /^Script error\.?$/i,
  /AbortError|The user aborted|signal is aborted/i,
  /Failed to fetch|Load failed|NetworkError|network error/i,
  /Non-Error promise rejection captured/i
];
export const isNoise = (msg) => NOISE.some((re) => re.test(String(msg || '')));

export function reportError({ kind = 'error', screen = 'app', message = '', stack = '', url } = {}) {
  try {
    const msg = String(message || '').slice(0, 300);
    if (!msg || isNoise(msg)) return;
    const key = `${kind}|${screen}|${msg}`;
    const now = Date.now();
    if (sent.has(key) && now - sent.get(key) < 60000) return;
    if (total >= MAX_PER_SESSION) return;
    sent.set(key, now);
    total++;
    fetch(`${API_URL}/logs/client`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind, screen, message: msg,
        stack: String(stack || '').split('\n').slice(0, 5).join('\n').slice(0, 800),
        url: url != null ? url : window.location.hash,
        commit: commit()
      })
    }).catch(() => {});
  } catch (e) {
    // בלי דיווח
  }
}

// שגיאות שלא נתפסו בשום מקום (מחוץ לציור של React)
export function installGlobalErrorReporting() {
  if (typeof window === 'undefined' || window.__errorReportingInstalled) return;
  window.__errorReportingInstalled = true;
  window.addEventListener('error', (e) => {
    if (!e || !e.message) return; // משאב שלא נטען (תמונה) - לא תקלה בקוד
    reportError({ kind: 'error', message: e.message, stack: e.error?.stack || `${e.filename || ''}:${e.lineno || ''}` });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    reportError({ kind: 'error', message: r?.message || String(r || ''), stack: r?.stack || '' });
  });
}
