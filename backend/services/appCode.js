// רובוגול מחפש בקוד השרת (כלי search_app, למנהל הראשי): שאלות "איך זה
// עובד", "מתי נשלחת", "למה" נענות ממה שהקוד עושה בפועל ולא מזיכרון. ההערות
// בקוד בעברית ומסבירות את הסיבות. קוד בלבד - בלי קבצי הגדרות וסודות.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIRS = ['services', 'routes', 'models', 'middleware'];
const SECRET = /(password|secret|token|api_?key)\w*['"]?\s*(?:[:=]|\|\|)\s*['"`][^'"`]{3,}/i;
let cache = null;
const files = () => {
  if (cache) return cache;
  const list = [['server.js', path.join(ROOT, 'server.js')]];
  for (const d of DIRS) for (const f of fs.readdirSync(path.join(ROOT, d))) if (f.endsWith('.js') && !/\.test\.js$/.test(f)) list.push([`${d}/${f}`, path.join(ROOT, d, f)]);
  // שורה עם סיסמה או מפתח כתובים בקוד לא יוצאת החוצה
  cache = list.map(([name, p]) => ({ name, lines: fs.readFileSync(p, 'utf8').split('\n').map((l) => (SECRET.test(l) ? '// [הוסתר]' : l)) }));
  return cache;
};

const words = (q) => [...new Set(String(q || '').toLowerCase().split(/[^\p{L}\p{N}_]+/u).filter((w) => w.length > 1))].slice(0, 12);

const WINDOW = 14;
const MAX_CHARS = 16000;
/** { q: מילים בעברית או באנגלית, file: קובץ מסוים, from: שורה } */
function searchApp({ q, file, from } = {}) {
  if (file) {
    const f = files().find((x) => x.name === file);
    if (!f) return { error: `אין קובץ "${file}"` };
    const start = Math.max(1, Number(from) || 1);
    const rows = f.lines.slice(start - 1, start + 219);
    return { file, from: start, totalLines: f.lines.length, code: rows.join('\n').slice(0, MAX_CHARS) };
  }
  const ws = words(q);
  if (!ws.length) return { error: 'חסר q' };
  const hits = [];
  for (const f of files()) {
    const low = f.lines.map((l) => l.toLowerCase());
    for (let i = 0; i < low.length; i += WINDOW) {
      const text = low.slice(i, i + WINDOW).join('\n');
      const found = ws.filter((w) => text.includes(w));
      // כמה מילים שונות, והערה מסבירה שווה יותר משורת קוד
      if (found.length) hits.push({ f, i, score: found.length * 10 + found.filter((w) => low.slice(i, i + WINDOW).some((l) => l.trim().startsWith('//') && l.includes(w))).length * 4 + ws.filter((w) => f.name.toLowerCase().includes(w)).length * 6 });
    }
  }
  if (!hits.length) return { rows: [], note: 'לא נמצא בקוד השרת. נסה מילים אחרות (גם באנגלית), ואל תסיק שהיכולת לא קיימת: ייתכן שהיא רק במסכים' };
  hits.sort((a, b) => b.score - a.score);
  const rows = [];
  let size = 0;
  for (const h of hits.slice(0, 14)) {
    const code = h.f.lines.slice(Math.max(0, h.i - 3), h.i + WINDOW + 6).join('\n').slice(0, 1800);
    if (size + code.length > MAX_CHARS) break;
    size += code.length;
    rows.push({ file: h.f.name, line: h.i + 1, code });
  }
  return { rows, moreMatches: Math.max(0, hits.length - rows.length) };
}

module.exports = { searchApp };
