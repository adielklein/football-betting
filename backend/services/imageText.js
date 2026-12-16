// קריאת צילום מסך (רשימת משחקים מוואטסאפ) לפני שרובוגול עונה.
//
// כשהמודל גם קורא וגם מחליט באותה פעולה, הוא נוטה "להשלים" רשימה שנראית
// לו הגיונית במקום מה שכתוב באמת. לכן קודם שלב נפרד שרק מעתיק את הטקסט,
// מילה במילה, עם המודלים החזקים - ורובוגול עובד מההעתקה (והתמונה עדיין
// מצורפת לו). אם הקריאה נכשלה - null, ורובוגול מסתדר עם התמונה לבד.
const gemini = require('./gemini');

const PROMPT = `העתק במדויק את כל הטקסט שבצילום המסך, שורה אחרי שורה, בסדר שבו הוא מופיע.
- אל תתקן, אל תשלים ואל תפרש. כתוב בדיוק מה שכתוב, גם קיצורים ושגיאות כתיב.
- בצ'אט (וואטסאפ וכו'): לפני כל הודעה שורה עם שם השולח ונקודתיים, ואחריה תוכן ההודעה.
- השמט שעות, אייקונים, כפתורים ותפריטים של האפליקציה.
- מילה שלא קריאה - כתוב [?] במקומה.
- תמונות בתוך הצ'אט (בלי טקסט) - כתוב [תמונה].
החזר רק את הטקסט המועתק.`;

async function readImage({ mime, data }) {
  try {
    const r = await gemini.generate({
      contents: [{ role: 'user', parts: [{ text: PROMPT }, { inlineData: { mimeType: mime, data } }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 2500 }
    }, { prefer: ['gemini-3-flash-preview', 'gemini-flash-latest'], race: 2, raceMs: 15000, budgetMs: 25000 });
    const text = String(r.text || '').trim();
    return text ? text.slice(0, 4000) : null;
  } catch (e) {
    console.warn('🤖 [agent] קריאת התמונה נכשלה:', e.status || '', e.message);
    return null;
  }
}

module.exports = { readImage, PROMPT };
