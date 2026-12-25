// ⏳ הימור הארכה (כלל ליגה). אותם תנאים כמו בשרת (backend/services/extraTime.js)

// האם תיקו אחרי 90 דקות במשחק הזה מוביל להארכה: מה שהמנהל קבע, ואם לא - 365
export const etEligible = (match) => {
  const et = match?.et;
  if (!et) return false;
  return et.override === true || et.override === false ? et.override : et.auto === true;
};

const n = (v) => (v === '' || v === null || v === undefined || !Number.isInteger(Number(v)) || Number(v) < 0 ? null : Number(v));

// הניחוש מתאים להימור: ההימור תיקו, והשערים לא יורדים
export const validGuess = (prediction, guess) => {
  const p1 = n(prediction?.team1Goals), p2 = n(prediction?.team2Goals), a = n(guess?.team1Goals), b = n(guess?.team2Goals);
  return p1 !== null && p1 === p2 && a !== null && b !== null && a >= p1 && b >= p2;
};

// הכפתור מופיע רק כשהמנהל הדליק את הכלל, במשחק מתאים, ורק למי שהימר תיקו
export const etOffered = (rules, match, prediction) => {
  const p1 = n(prediction?.team1Goals);
  return !!rules?.extraTime && etEligible(match) && p1 !== null && p1 === n(prediction?.team2Goals);
};

export const etHit = (prediction, guess, final) => validGuess(prediction, guess) && !!final
  && n(final.team1Goals) !== null && n(guess.team1Goals) === n(final.team1Goals) && n(guess.team2Goals) === n(final.team2Goals);

export const ptsText = (p) => (p === 1 ? '+1 נקודה' : `+${p} נק׳`);
