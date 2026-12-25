import React from 'react';
import Score from './Score';

// הערה על תוצאה שהוכרעה מעבר ל-90 דקות.
//
// הניקוד במשחק הזה נקבע לפי 90 דקות בלבד - כך זה תמיד היה, וכך זה נכון:
// מי שניחש תיקו לא צריך להפסיד בגלל שער בהארכה. אבל בלי לומר את זה,
// השחקן רואה 1-1 באפליקציה ו-2-1 בטלוויזיה, ומסיק שיש כאן באג.
//
// מוצג רק כשבאמת הייתה הארכה או פנדלים, ולכן ברוב המשחקים אינו קיים.

function ResultNote({ result, style }) {
  const final = result?.finalScore;
  if (!final || final.team1Goals == null || final.team2Goals == null) return null;

  const pens = final.penalties;
  // Score שומר על הסדר של שאר המסך: הקבוצה הראשונה מימין
  const end = <Score home={final.team1Goals} away={final.team2Goals} />;
  const text = pens && pens.team1 != null
    ? <>הוכרע בפנדלים <Score home={pens.team1} away={pens.team2} /> ({end} בהארכה)</>
    : <>הסתיים {end} אחרי הארכה</>;

  return (
    <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', lineHeight: 1.5, ...style }}>
      ⏱️ {text} · הניקוד לפי 90 דקות
    </div>
  );
}

export default ResultNote;
