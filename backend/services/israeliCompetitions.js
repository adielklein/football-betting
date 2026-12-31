// כל תחרויות הכדורגל הישראליות שיש ב-365: ליגות, גביעים, נשים ונוער.
//
// המזהים לא כתובים כאן: מזהה שגוי לא נכשל אלא מצביע בשקט על תחרות אחרת.
// לכן שואלים את 365 עצמם, ומקבלים רק תחרות שמסומנת אצלם גם כדורגל וגם ישראל.
//
// רץ אחרי עליית השרת, פעם בשבוע לכל היותר (כך תחרות ש-365 מוסיפים תיכנס גם
// היא). כל תחרות נוצרת פעם אחת בלבד: מנהל שמוחק תחרות לא יקבל אותה בחזרה.
const ISRAEL = 6; // מזהה ישראל ב-365
const QUERIES = ['ישראל', 'ליגת העל', 'ליגה לאומית', 'ליגה א', 'ליגה ב', 'ליגה ג', 'גביע המדינה', 'גביע הטוטו', 'אלוף האלופים', 'ליגת העל נשים', 'ליגת העל לנוער', 'Israel'];
const RUN_KEY = 'competitions:israel';
const WEEK_MS = 7 * 24 * 3600e3;
const COLORS = ['#7048b6', '#1c7ed6', '#0c8599', '#2b8a3e', '#a61e4d', '#c2410c', '#5c6b7a'];

const norm = (s) => String(s || '').toLowerCase().replace(/["'`׳״]/g, '').replace(/\s+/g, ' ').trim();
const isIsraeliFootball = (c) => c && c.id != null && c.name && c.sportId === 1
  && (c.countryId === ISRAEL || (c.countryId == null && c.country === 'ישראל'));

// תחרות שנוספה כאן (נוער, נשים, ליגות נמוכות). אפשר לייבא ולחפש בה, אבל היא לא
// נכנסת לרשימה שרובוגול בוחר ממנה לבד ולא לשמות השבועות: בקשה ל-365 על כל
// אחת הייתה מאטה אותם, והמשחקים שלהן דוחקים את הגדולים
const PREFIX = 'israeli-365-';
const isMinor = (league) => String(league?.key || '').startsWith(PREFIX);

async function addIsraeliCompetitions({
  League = require('../models/League'),
  marks = require('mongoose').connection.db.collection('migrations'),
  search = require('./scores365Api').searchCompetitions,
  now = Date.now()
} = {}) {
  const last = await marks.findOne({ key: RUN_KEY });
  if (last && now - new Date(last.at).getTime() < WEEK_MS) return null;

  const found = new Map();
  for (const q of QUERIES) {
    const r = await search(q).catch(() => null);
    for (const c of r?.competitions || []) if (isIsraeliFootball(c)) found.set(Number(c.id), c);
  }
  // 365 לא ענו - לא מסמנים, וננסה שוב בעלייה הבאה
  if (!found.size) { console.warn('⚠️ [competitions] 365 לא החזיר תחרויות ישראליות'); return { added: [], linked: [] }; }

  const existing = await League.find({}).lean();
  const have = new Set(existing.map((l) => l.scores365CompetitionId).filter((x) => x != null).map(Number));
  const added = []; const linked = [];
  for (const [id, c] of [...found].sort((a, b) => a[0] - b[0])) {
    const key = `competition:365:${id}`;
    if (await marks.findOne({ key })) continue;
    if (!have.has(id)) {
      // קיימת אצלנו בלי מזהה (גביע הטוטו) - מחברים אותה, לא יוצרים שנייה
      const same = existing.find((l) => l.region === 'ישראל' && l.scores365CompetitionId == null && norm(l.name) === norm(c.name));
      if (same) {
        await League.updateOne({ _id: same._id }, { $set: { scores365CompetitionId: id, scores365Name: c.name } });
        same.scores365CompetitionId = id;
        linked.push(c.name);
      } else {
        await League.create({
          name: c.name, key: `${PREFIX}${id}`, color: COLORS[id % COLORS.length], type: 'club', region: 'ישראל',
          order: 4, scores365CompetitionId: id, scores365Name: c.name
        });
        added.push(c.name);
      }
    }
    await marks.updateOne({ key }, { $set: { key, at: new Date(now) } }, { upsert: true });
  }
  await marks.updateOne({ key: RUN_KEY }, { $set: { key: RUN_KEY, at: new Date(now) } }, { upsert: true });
  console.log(`⚽ [competitions] ישראל: ${found.size} ב-365, נוספו: ${added.join(', ') || 'אין'}${linked.length ? `, חוברו: ${linked.join(', ')}` : ''}`);
  return { added, linked };
}

module.exports = { addIsraeliCompetitions, isMinor, QUERIES };
