// "דרמה בדקה ה-90": גול מהדקה ה-90 והלאה (כולל תוספת הזמן) ששינה את מצב
// ההימור של שחקן - הצלה ("בול בדקה ה-90!") או שבר ("לוזר בדקה ה-90").
// רק למי שהפעיל את ההתראה בהגדרות (pushSettings.lateDramaAlerts).

// "90'", "90+3'", "93'" -> מהדקה ה-90. "מחצית", null -> לא
const isLate = (minute) => {
  const m = /^(\d+)/.exec(String(minute || '').trim());
  return !!m && Number(m[1]) >= 90;
};

// מצב הימור מול תוצאה: 2 = בול, 1 = כיוון, 0 = פספוס
const sign = (a, b) => Math.sign(a - b);
const outcome = (pred, s) => {
  if (!pred || pred.team1Goals == null || pred.team2Goals == null || s.team1Goals == null || s.team2Goals == null) return null;
  if (pred.team1Goals === s.team1Goals && pred.team2Goals === s.team2Goals) return 2;
  return sign(pred.team1Goals, pred.team2Goals) === sign(s.team1Goals, s.team2Goals) ? 1 : 0;
};

// מה הגול עשה להימור: { kind: 'win'|'loss', from, to } או null
const dramaFor = (pred, before, after) => {
  const a = outcome(pred, before);
  const b = outcome(pred, after);
  if (a == null || b == null || a === b) return null;
  return { kind: b > a ? 'win' : 'loss', from: a, to: b };
};

const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];

// טקסט ההתראה - שונה בכל פעם, קצת מצחיק, ומתאים לכולם (בלי פנייה בזכר או נקבה)
const dramaText = ({ kind, to }, match, score, seed = Date.now()) => {
  const line = `${match.team1} ${score.team1Goals}-${score.team2Goals} ${match.team2}`;
  if (kind === 'win' && to === 2) {
    return pick([
      { title: '🎯 בול בדקה ה-90!', body: `${line} · הגול המאוחר עשה לך את הערב. גאונות טהורה` },
      { title: '🚨 נס בדקה ה-90 - בול!', body: `${line} · ידעת. כולם יגידו מזל, אנחנו יודעים את האמת 😎` },
      { title: '🔥 בול ברגע האחרון!', body: `${line} · זה בדיוק מה שהימרת. תתחילו להשתחוות` }
    ], seed);
  }
  if (kind === 'win') {
    return pick([
      { title: '🙌 הצלה בדקה ה-90!', body: `${line} · מהפספוס לכיוון הנכון ברגע האחרון. מזל או כישרון?` },
      { title: '😮‍💨 נשמת לרווחה בדקה ה-90', body: `${line} · הגול המאוחר החזיר את ההימור שלך לחיים` },
      { title: '🦸 גול הצלה בדקה ה-90!', body: `${line} · מישהו שם למעלה אוהב אותך` }
    ], seed);
  }
  if (to === 1) {
    return pick([
      { title: '💔 הבול נשרף בדקה ה-90', body: `${line} · נשאר רק הכיוון. היית כל כך קרוב...` },
      { title: '😩 כמעט בול. כמעט.', body: `${line} · גול בדקה ה-90 לקח לך את הבול. לפחות הכיוון נשאר` }
    ], seed);
  }
  return pick([
    { title: '🫠 לוזר בדקה ה-90', body: `${line} · עוד שנייה והיה לך את זה. עוד שנייה.` },
    { title: '😭 נשבר בדקה ה-90', body: `${line} · ההימור התאדה ברגע האחרון. כדורגל, אכזרי כמו תמיד` },
    { title: '🤡 הפסד בתוספת הזמן', body: `${line} · היה לך את זה 90 דקות. היה.` },
    { title: '🪦 נוחו בשלום, ההימור', body: `${line} · נפטר בדקה ה-90 אחרי מאבק אמיץ` }
  ], seed);
};

module.exports = { isLate, outcome, dramaFor, dramaText };
