// ניסוח שמות לשבוע בעזרת Gemini (services/gemini.js, המפתח רק בשרת).
//
// המודל מקבל רק עובדות: באילו ימים משחקים, אילו תחרויות ומחזורים, חג אם
// יש, ושמות השבועות הקודמים - כדי לשמור על הסגנון של המנהל. אין כאן שמות
// משתמשים, הימורים או כל מידע אישי. אם אין מפתח, המכסה נגמרה או שהתשובה
// לא תקינה - מוחזר [] והאפליקציה מסתפקת בהצעות לפי כללים.

const gemini = require('./gemini');

const DAY_KIND = { weekend: 'סוף שבוע', midweek: 'אמצע שבוע', mixed: 'גם סוף שבוע וגם אמצע שבוע' };
const KIND = { league: 'ליגה', cup: 'גביע', europe: 'אירופאית', national: 'נבחרות' };

// מגבלת שימוש: המכסה החינמית משותפת לכל המנהלים
const PER_DAY = 40;
const usage = new Map();
const overLimit = (userId) => {
  const now = Date.now();
  const key = String(userId || 'anon');
  const list = (usage.get(key) || []).filter((t) => now - t < 24 * 3600 * 1000);
  if (list.length >= PER_DAY) { usage.set(key, list); return true; }
  list.push(now);
  usage.set(key, list);
  return false;
};

const buildPrompt = (facts, history, rules, corrections = []) => {
  const comps = facts.competitions.length
    ? facts.competitions.map((c) => `- ${c.name} (${KIND[c.kind]}): ${c.count} משחקים${c.rounds.length ? `, ${c.rounds.join(' / ')}` : ''}`).join('\n')
    : '- לא נמצאו משחקים בטווח הזה';
  const MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const past = history.length ? history.map((w) => `- ${w.name}${w.month ? ` (${MONTHS[w.month]})` : ''}`).join('\n') : '- אין עדיין שבועות קודמים';
  return [
    'אתה עוזר למנהל של משחק ניחושי כדורגל בין חברים לתת שם לשבוע הימורים חדש.',
    'השם מוצג למשתמשים בכותרת ובהתראות, ולכן הוא קצר (עד 30 תווים), בעברית, ובלי אימוג\'י.',
    'הכי חשוב: לשמור על הסגנון והמספור של השמות הקודמים. אם הם ממוספרים - להמשיך את המספור הנכון (שים לב אם המספור מתחיל מחדש בכל חודש).',
    'אם יש משהו מיוחד בשבוע (ליגת האלופות באמצע שבוע, גביע, חלון נבחרות, חג, מחזור מיוחד) - אפשר לציין אותו.',
    '',
    `תאריכים: ${facts.from} עד ${facts.to} (${DAY_KIND[facts.dayKind]}), חודש ${MONTHS[facts.month] || ''}`,
    facts.holiday ? `מועד מיוחד: ${facts.holiday}` : '',
    'התחרויות שמשוחקות:',
    comps,
    '',
    'שמות השבועות הקודמים (מהחדש לישן):',
    past,
    '',
    'הצעות שכבר חושבו לפי כללים (אפשר לאמץ, לשפר או להציע אחרות):',
    rules.map((r) => `- ${r.name}`).join('\n') || '- אין',
    '',
    corrections.length ? 'כך המנהל תיקן הצעות קודמות (למד מזה את הטעם שלו, וזה גובר על הכללים):' : '',
    corrections.map((c) => `- הוצע "${c.suggested}", המנהל בחר "${c.chosen}"`).join('\n'),
    'השם עצמו בלבד: בלי שם החודש, בלי סוגריים ובלי תאריכים (החודש נשמר בשדה נפרד).',
    'החזר 3 הצעות שונות, הטובה ביותר ראשונה, וסיבה קצרה (עד 8 מילים) לכל אחת.'
  ].filter((l) => l !== '' && l != null).join('\n');
};

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING' }, why: { type: 'STRING' } },
        required: ['name', 'why']
      }
    }
  },
  required: ['suggestions']
};

// "סופ"ש 1 (דצמבר)" -> "סופ"ש 1": החודש נשמר בשדה משלו
const cleanName = (v) => String(v || '').replace(/\s*\([^)]*\)\s*/g, ' ')
  .replace(/([\u05D0-\u05EA])[^\u0590-\u05FF\sA-Za-z0-9"'״׳\-\/.:,!?&+]([\u05D0-\u05EA])/g, '$1"$2')
  .replace(/[\u0E00-\u0E7F\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/g, '')
  .replace(/\s+/g, ' ').trim().slice(0, 40);

// userId 'cron' = ההכנה הלילית: יש לה תקרה משלה (MAX_LEAGUES), לא של מנהל
const aiSuggestions = async ({ facts, history, rules, corrections = [], userId }) => {
  if (!gemini.isEnabled()) return { suggestions: [], status: 'off' };
  if (userId !== 'cron' && overLimit(userId)) return { suggestions: [], status: 'limit' };
  try {
    const result = await gemini.generate({
      contents: [{ role: 'user', parts: [{ text: buildPrompt(facts, history, rules, corrections) }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.7, maxOutputTokens: 400 }
    }, {
      // החלון מחכה לתשובה: המודל הקל עונה בשנייה-שתיים, והגדולים נתקעים
      // לפעמים עשרות שניות. אחרי 9 שניות מוותרים, ונשארות הצעות הכללים
      prefer: ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
      race: 3,
      budgetMs: 9000
    });
    const parsed = JSON.parse(result.text || '{}');
    const suggestions = (parsed.suggestions || [])
      .map((s) => ({ name: cleanName(s.name), why: String(s.why || '').trim().slice(0, 80), source: 'ai' }))
      .filter((s) => s.name)
      .slice(0, 3);
    return { suggestions, status: 'ok', model: result.model };
  } catch (err) {
    console.warn(`⚠️ [AI] week names failed: ${err.status || ''} ${err.message}`);
    return { suggestions: [], status: 'error' };
  }
};

module.exports = { aiSuggestions, buildPrompt, cleanName };
