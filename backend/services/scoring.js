// חישוב הניקוד להימור בודד. זו הלוגיקה המרכזית של האפליקציה, ולכן היא יושבת
// במודול נפרד בלי תלות במסד או ב-express - כדי שאפשר יהיה לבדוק אותה ישירות
// (ראה services/scoring.test.js).
//
// ללא יחסים: תוצאה מדויקת = 3, כיוון נכון = 1.
// עם יחסים:  תוצאה מדויקת = היחס * 2/3, כיוון נכון = היחס / 3 (מעוגל לעשירית).
// היחס שנלקח הוא זה שמתאים לתוצאה שקרתה בפועל, לא לזו שהמהמר ניחש.

const outcomeOf = (team1Goals, team2Goals) =>
  team1Goals > team2Goals ? 'home' : team1Goals < team2Goals ? 'away' : 'draw';

const roundToTenth = (n) => Math.round(n * 10) / 10;

function calculateMatchPoints(prediction, result, odds) {
  const predTeam1 = prediction.team1Goals;
  const predTeam2 = prediction.team2Goals;
  const resultTeam1 = result.team1Goals;
  const resultTeam2 = result.team2Goals;

  const predOutcome = outcomeOf(predTeam1, predTeam2);
  const resultOutcome = outcomeOf(resultTeam1, resultTeam2);

  const isExact = predTeam1 === resultTeam1 && predTeam2 === resultTeam2;
  const isDirection = predOutcome === resultOutcome;

  // יחס 0 או חסר נחשב כ"אין יחסים" - ככה זה התנהג מאז ומתמיד
  const hasOdds = !!(odds && (odds.homeWin || odds.draw || odds.awayWin));

  if (!hasOdds) {
    if (isExact) return 3;
    if (isDirection) return 1;
    return 0;
  }

  // אם דווקא היחס של התוצאה שקרתה חסר, נופלים ל-1 כדי לא לאפס את המהמר
  let relevantOdd = 1;
  if (resultOutcome === 'home' && odds.homeWin) relevantOdd = odds.homeWin;
  else if (resultOutcome === 'draw' && odds.draw) relevantOdd = odds.draw;
  else if (resultOutcome === 'away' && odds.awayWin) relevantOdd = odds.awayWin;

  if (isExact) return roundToTenth((relevantOdd * 2) / 3);
  if (isDirection) return roundToTenth(relevantOdd / 3);
  return 0;
}

// "כמה קרוב היית" - המרחק בשערים בין הניחוש לתוצאה שקרתה.
//
// מרחק 0 הוא בול. מרחק 1 אומר ששער אחד, לכאן או לכאן, היה הופך את הניחוש
// לבול מדויק - וזה בדיוק הסיפור שמעניין את המהמר. המדד עובד גם כשהכיוון
// היה שגוי: ניחוש 1-1 מול תוצאה 2-1 הוא מרחק 1, אף שלא זיכה בכלום.
const goalDistance = (prediction, result) =>
  Math.abs(prediction.team1Goals - result.team1Goals) +
  Math.abs(prediction.team2Goals - result.team2Goals);

// כמה נקודות עלה למהמר הפער הזה: מה שהיה מקבל על בול, פחות מה שקיבל בפועל.
// מוחזר גם המרחק, כדי שאפשר יהיה לסנן "שער אחד" מ"שלושה שערים".
const nearMiss = (prediction, result, odds) => {
  const distance = goalDistance(prediction, result);
  const actual = calculateMatchPoints(prediction, result, odds);
  // הניקוד על בול תלוי בתוצאה שקרתה, ולכן מחושב מול התוצאה עצמה
  const ifExact = calculateMatchPoints(result, result, odds);
  return {
    distance,
    points: actual,
    pointsIfExact: ifExact,
    lost: roundToTenth(Math.max(0, ifExact - actual))
  };
};

// כללי ליגה מיוחדים (services/leagueRules.js) מעל הניקוד הרגיל.
// rules: { bigExact: { minGoals, points } | null, boost: { multiplier } | null }
// bigExact - בול במשחק שהובקעו בו minGoals שערים או יותר שווה points במקום 3.
//   רק בלי יחסים: ביחסים הבול כבר תלוי ביחס.
// boost - משחק הבוסט של השחקן: הנקודות כפול multiplier (אחרי bigExact).
// contrarian - 🐺 נגד הזרם: ההימור הוא היחיד על ניצחון של קבוצה (loneWolfKeys),
//   והקבוצה ניצחה - points נוספות, מעל הכל (לא מוכפלות בבוסט).
// extraTime - ⏳ הימור הארכה: מי שהימר תיקו וניחש בדיוק את התוצאה בסוף ההארכה
//   (בלי פנדלים) - points נוספות, גם אם לא דייק ב-90. לא מוכפלות בבוסט.
const extraTimeHit = (prediction, guess, final) => !!guess && !!final
  && final.team1Goals != null && final.team2Goals != null
  && prediction.team1Goals === prediction.team2Goals
  && guess.team1Goals === final.team1Goals && guess.team2Goals === final.team2Goals;

function calculateBetPoints(prediction, result, odds, { rules = null, boost = false, loneWolf = false, extraTime = null } = {}) {
  let pts = calculateMatchPoints(prediction, result, odds);
  if (!rules) return pts;
  const hasOdds = !!(odds && (odds.homeWin || odds.draw || odds.awayWin));
  const exact = prediction.team1Goals === result.team1Goals && prediction.team2Goals === result.team2Goals;
  const goals = Number(result.team1Goals) + Number(result.team2Goals);
  if (rules.bigExact && exact && !hasOdds && goals >= rules.bigExact.minGoals) pts = rules.bigExact.points;
  if (rules.boost && boost) pts = roundToTenth(pts * rules.boost.multiplier);
  if (rules.contrarian && loneWolf && outcomeOf(prediction.team1Goals, prediction.team2Goals) === outcomeOf(result.team1Goals, result.team2Goals)) {
    pts = roundToTenth(pts + rules.contrarian.points);
  }
  if (rules.extraTime && extraTimeHit(prediction, extraTime, result.finalScore)) pts = roundToTenth(pts + rules.extraTime.points);
  return pts;
}

// 🐺 נגד הזרם: במשחק שהימרו עליו לפחות 1 + LONE_WOLF_MIN_OTHERS שחקנים, מי
// שהיה היחיד שהימר על ניצחון של קבוצה (כל השאר - ניצחון של השנייה או
// תיקו). תיקו לא נחשב "קבוצה". counted(userId) - מי נספר: בלי מנהלים ובוט.
// מחזיר Set של "userId:matchId" (keyOf). הבונוס עצמו רק אם הקבוצה ניצחה.
const LONE_WOLF_MIN_OTHERS = 3;
function loneWolfKeys(bets, counted = () => true) {
  const byMatch = new Map();
  for (const b of bets || []) {
    const p = b && b.prediction;
    if (!p || p.team1Goals == null || p.team2Goals == null) continue;
    const uid = String(b.userId?._id || b.userId);
    if (!counted(uid)) continue;
    const mid = String(b.matchId?._id || b.matchId);
    if (!byMatch.has(mid)) byMatch.set(mid, []);
    byMatch.get(mid).push({ uid, side: outcomeOf(p.team1Goals, p.team2Goals) });
  }
  const out = new Set();
  for (const [mid, list] of byMatch) {
    if (list.length < 1 + LONE_WOLF_MIN_OTHERS) continue;
    for (const side of ['home', 'away']) {
      const wolves = list.filter((x) => x.side === side);
      if (wolves.length === 1) out.add(`${wolves[0].uid}:${mid}`);
    }
  }
  return out;
}

module.exports = { calculateMatchPoints, calculateBetPoints, loneWolfKeys, LONE_WOLF_MIN_OTHERS, outcomeOf, goalDistance, nearMiss };
