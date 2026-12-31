// מה רובוגול עושה עכשיו - שורות התקדמות שמוצגות למנהל בזמן שהוא חושב
// (routes/agent.js, כשהלקוח מבקש stream). שני סוגים:
//   step    - שלב שהשרת עושה בעצמו (קורא נתונים, מכין גרף...), בעברית
//   thought - תקציר מחשבה של המודל. Gemini כותב אותם באנגלית גם כשמבקשים
//             עברית, אז הם מתורגמים במודל קטן ומהיר; אם התרגום נכשל - מדלגים
const gemini = require('./gemini');

const NAMES = {
  users: 'המשתמשים', weeks: 'המחזורים', matches: 'המשחקים', bets: 'ההימורים', scores: 'הניקוד',
  boosts: 'הבוסטים', leagues: 'הליגות', memberships: 'חברי הליגות', exclusions: 'ההחרגות',
  competitions: 'התחרויות', activity: 'יומן הפעילות', audit: 'יומן המנהלים', pushes: 'הפושים שנשלחו',
  payments: 'התשלומים', inapp: 'ההודעות באפליקציה', story_views: 'הצפיות בסיכומים', errors: 'התקלות',
  settings: 'הגדרות המערכת', week_names: 'שמות השבועות', agent_chats: 'השיחות עם רובוגול'
};

const MAX_THOUGHTS = 8;

// "בודק בהימורים (סיכום)"
function readStep(call) {
  const a = (call && call.args) || {};
  if (call.name === 'server_logs') return `קורא את לוגי השרת${a.search ? ` (מחפש "${String(a.search).slice(0, 40)}")` : ''}`;
  if (call.name === 'stats') return `מחשב על כל ההימורים${a.title ? `: ${String(a.title).slice(0, 60)}` : ''}`;
  if (call.name === 'compare_player') return 'משווה את כל ההימורים על אותם משחקים';
  if (call.name === 'app_screen') return 'פותח את המסך המתאים באפליקציה';
  if (call.name === 'search_app') return 'בודק איך זה עובד באפליקציה';
  if (call.name === 'compare_payments') return 'משווה את הצילום לתשלומים באפליקציה';
  if (call.name === 'month_status') return 'בודק מי שילם ומי משתתף בחודש';
  if (call.name === 'upcoming_matches') return `סורק את לוח המשחקים${a.team || a.competition ? ` של ${String(a.team || a.competition).slice(0, 30)}` : ''} ובודק טבלאות, ערוצים וההעדפות שלך`;
  const where = NAMES[a.collection] || a.collection || 'הנתונים';
  const how = a.op === 'count' ? 'סופר' : a.op === 'aggregate' ? 'מסכם' : a.op === 'distinct' ? 'אוסף ערכים' : 'בודק';
  return `${how} ב${where}`;
}

// מה חזר מהקריאה, במילים
function readDone(data) {
  if (!data) return 'לא חזר כלום';
  if (data.error) return `השאילתה נכשלה (${String(data.error).slice(0, 80)}), מנסה אחרת`;
  if (data.screen) return 'קראתי את המסך';
  if (data.empty?.suspicious) return 'לא נמצא, כנראה חיפשתי לא נכון';
  if (typeof data.total === 'number') return data.total ? `עברתי על ${data.total} משחקים ודירגתי אותם` : 'אין משחקים בתאריכים האלה';
  if (typeof data.count === 'number' && !data.rows) return `התוצאה: ${data.count}`;
  const n = Array.isArray(data.rows) ? data.rows.length : Array.isArray(data.lines) ? data.lines.length : null;
  if (n === 0) return 'לא נמצאו שורות';
  if (n != null) return `נמצאו ${n} שורות${data.truncated ? ' (חלקי)' : ''}`;
  return 'קיבלתי תשובה';
}

// "**Title**\n\nbody" -> { title, body }
function splitThought(text) {
  const t = String(text || '').trim();
  const m = t.match(/^\*\*(.+?)\*\*\s*([\s\S]*)$/);
  return m ? { title: m[1].trim(), body: m[2].trim() } : { title: '', body: t };
}

const PROMPT = 'תרגם לעברית טבעית וקצרה את מחשבת העבודה הבאה של עוזר AI שמנהל ליגת הימורי כדורגל. '
  + 'גוף ראשון, זמן הווה, משפט אחד עד שניים לכל היותר, בלי הקדמות ובלי מרכאות. '
  + 'השאר שמות של אנשים וקבוצות כמו שהם (בעברית אם זה שם עברי). החזר רק את התרגום.\n\n';

// תרגום לפי הסדר: כל מחשבה מחכה לקודמת, כדי שהשורות יגיעו בסדר הנכון
function thoughtTranslator(emit, { translate = defaultTranslate } = {}) {
  let chain = Promise.resolve();
  let count = 0;
  return {
    push(text) {
      const { title, body } = splitThought(text);
      const src = [title, body].filter(Boolean).join('. ').slice(0, 700);
      if (!src || count >= MAX_THOUGHTS) return;
      count++;
      chain = chain.then(() => translate(src)).then((he) => { if (he) emit(he); }).catch(() => {});
    },
    // מחכה לתרגומים שבדרך, עד ms
    flush(ms = 3000) {
      return Promise.race([chain, new Promise((r) => setTimeout(r, ms))]);
    }
  };
}

async function defaultTranslate(text) {
  const r = await gemini.generate({
    contents: [{ role: 'user', parts: [{ text: PROMPT + text }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 200 }
  }, { prefer: ['gemini-flash-lite-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'], budgetMs: 9000 });
  const out = String(r.text || '').trim().replace(/^["«]|["»]$/g, '');
  return out.length > 240 ? out.slice(0, 237) + '...' : out;
}

module.exports = { readStep, readDone, splitThought, thoughtTranslator, NAMES };
