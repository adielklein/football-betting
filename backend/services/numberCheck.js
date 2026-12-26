// בדיקה אחרונה לפני שתשובה עם נתונים יוצאת: כל מספר שכתוב בה צריך להופיע
// בנתונים שנקראו או בשאלה עצמה. מה שלא - כנראה חושב או הומצא על ידי המודל.
const numbersIn = (text) => (String(text).match(/\d+(?:\.\d+)?/g) || []).map(Number);
const strip = (t) => String(t || '')
  .replace(/\d{4}-\d{2}(?:-\d{2})?/g, ' ').replace(/\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\b(?!\s*%)/g, (m) => (/^\d+\.\d$/.test(m) ? m : ' ')) // תאריכים; 2.4 נשאר מספר
  .replace(/\b\d{1,2}:\d{2}\b/g, ' ').replace(/^\s*\d+[.)]\s/gm, ' ').replace(/מקום\s+\d+/g, ' ');
function unsupported(reply, sources) {
  const known = new Set();
  for (const s of sources) for (const x of numbersIn(typeof s === 'string' ? s : JSON.stringify(s))) { known.add(x); known.add(Math.round(x)); known.add(Math.round(x * 10) / 10); }
  return [...new Set(numbersIn(strip(reply)))].filter((x) => x > 2 && !known.has(x));
}
module.exports = { unsupported };
