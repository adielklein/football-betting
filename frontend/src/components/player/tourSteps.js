import React from 'react';
import { lockModeOf } from '../../services/betLock';
import { TourAvatarPick } from './AvatarPicker';

// שלבי הסיור המודרך (components/Walkthrough.js), בקול של גולי - הכדור שמנחה.
// רק מה שצריך כדי לשחק: איך מהמרים, מתי נסגר, איך צוברים נקודות ואיפה
// רואים מה. בלי הסברים על עיצוב ואנימציות - את זה מגלים לבד.
// target = ערך data-tour של האלמנט שמואר (או רשימה - הראשון שגלוי);
// tab = לאיזו לשונית לעבור. כשמשנים התנהגות באפליקציה, מעדכנים גם כאן.
// בכוונה לא מוזכר: משחק הפנדלים הסודי.

const B = ({ children }) => <strong style={{ color: 'var(--text, #23272f)' }}>{children}</strong>;

// שלבים שצריכים שבוע פעיל עם משחקים על המסך
const BETTING = new Set(['week', 'countdown', 'score', 'points', 'rules', 'stats']);

// הימורים: פתוחים, חי עכשיו, הסתיימו - במסך אחד (פעם היו שתי לשוניות)
const SECTIONS_STEP = {
  id: 'sections',
  tab: 'betting',
  target: ['section-open', 'section-live', 'section-done', 'tab-betting'],
  title: 'הכל במסך אחד',
  body: <>ההימורים מחולקים ל<B>✍️ פתוחים להימור</B>, <B>🔴 חי עכשיו</B> ו<B>✅ הסתיימו</B>. לחיצה על כותרת <B>מקפלת</B> אותה או פותחת.</>
};

const allBetsStep = (perMatch) => ({
  id: 'allbets',
  tab: 'betting',
  target: ['section-live', 'section-done', 'tab-betting'],
  title: 'מה אחרים הימרו',
  body: <>{perMatch ? 'משחק שהתחיל' : 'כשההימורים נסגרים, משחק'} יורד ל<B>🔴 חי עכשיו</B> ואחר כך ל<B>✅ הסתיימו</B>. <B>לחיצה על המשחק</B> מראה מה כולם הימרו ואם ההימור שלך בול כרגע, ואפשר <B>להגיב באימוג'י</B> 😂🔥</>
});

// שבועות קודמים: מציר הזמן בסטטיסטיקה (פעם - לשונית היסטוריה)
// 🏛️ היכל התהילה - לשונית בטבלה
const HALL_STEP = {
  id: 'hall',
  tab: 'leaderboard',
  target: ['lb-hall', 'lb-tabs'],
  title: '🏛️ היכל התהילה',
  body: <>אלופי כל עונה וכל חודש, ארון התארים של כל אחד, והשיאים של הליגה מאז ומעולם. שובר שיא? הוא מסומן <B>✨ חדש</B>.</>
};

const TIMELINE_STEP = {
  id: 'timeline',
  tab: 'stats',
  target: ['stats-timeline', 'stats-sections', 'tab-stats'],
  title: 'שבועות קודמים',
  body: <>ב<B>📈 ציר זמן</B> לחיצה על שבוע פותחת אותו: מה הימרת, <B>מה כולם הימרו</B> ולוח התוצאות של השבוע.</>
};

export const buildTourSteps = ({ week, hasMatches = true, user, onProfileChange, rules = null } = {}) => {
  // בלי שבוע ידוע - ברירת המחדל לשבוע חדש: כל משחק נסגר בנפרד
  const perMatch = week ? lockModeOf(week) === 'match' : true;

  const steps = [
    {
      id: 'welcome',
      tab: 'betting',
      title: 'היי, אני גולי!',
      body: <>אראה לך בדקה איך הכל עובד. אפשר לדלג מתי שרוצים.</>,
      cta: 'יאללה'
    },
    // דמות משלך ממשפחת גולי - מופיעה בכותרת ובטבלה. אפשר לדלג ולבחור אחר כך
    ...(user ? [{
      id: 'avatar',
      tab: 'betting',
      title: 'קודם כל - דמות!',
      body: (
        <>
          בוחרים דמות ממשפחת גולי. היא תופיע <B>ליד השם שלך בטבלה</B>.
          <TourAvatarPick user={user} onProfileChange={onProfileChange} />
        </>
      )
    }] : []),
    {
      id: 'week',
      tab: 'betting',
      target: 'week-panel',
      title: 'השבוע שלך',
      body: <>למעלה המשחקים שעוד אפשר להמר עליהם, וכמה מהם כבר מילאת. <B>📅 ליומן</B> מוסיף את המשחקים ליומן של הטלפון, עם תזכורת.</>
    },
    {
      id: 'countdown',
      tab: 'betting',
      target: 'countdown',
      title: 'מתי נסגר?',
      body: perMatch
        ? <><B>כל משחק נסגר ברגע שהוא מתחיל.</B> עד אז אפשר להמר ולשנות.</>
        : <>כל המשחקים של השבוע נסגרים יחד, כשהראשון מתחיל.</>
    },
    {
      id: 'score',
      tab: 'betting',
      target: 'score-inputs',
      title: 'מנחשים תוצאה',
      body: <>מקלידים את התוצאה - וזהו. <B>זה נשמר לבד.</B></>
    },
    {
      id: 'points',
      tab: 'betting',
      target: ['odds', 'match-card'],
      title: 'ככה צוברים נקודות',
      body: (
        <>
          <B>בול</B> (התוצאה המדויקת) = 3 נקודות. <B>כיוון</B> (ניצחון, תיקו או
          הפסד נכונים) = נקודה אחת.
          <br />
          במשחק עם <B>יחסים</B> (1 / X / 2 על הכרטיס) הניקוד לפי היחס של מה שקרה:
          כיוון = היחס חלקי 3, בול = פי שניים. הפתעה שווה יותר.
        </>
      )
    },
    {
      id: 'stats',
      tab: 'betting',
      target: 'stats-pill',
      title: 'צריך עזרה להחליט?',
      body: <>ב-<B>📊 נתונים</B> יש תחזית, יחסים, כושר אחרון וראש בראש.</>
    },
    SECTIONS_STEP,
    allBetsStep(perMatch),
    {
      id: 'leaderboard',
      tab: 'leaderboard',
      target: 'lb-tabs',
      title: 'הטבלה',
      body: (
        <>
          חודשי, שבועי, עונתי וכללי. <B>🐒 McCannkey</B> הוא מחשב שמהמר לפי
          התחזית - נראה מי מנצח אותו.
        </>
      )
    },
    HALL_STEP,
    {
      id: 'mystats',
      tab: 'stats',
      target: ['wrapped', 'stats-sections', 'tab-stats'],
      title: 'הסטטיסטיקה שלך',
      body: <><B>🎁 Gamball Wrapped</B> - הסיכום שלך לחודש ולעונה, ו<B>🏁 המרוץ</B>: איך הטבלה זזה החודש, משחק אחרי משחק. ומתחת - רצפים והניקוד לאורך העונה.</>
    },
    TIMELINE_STEP,
    {
      id: 'notifications',
      tab: 'settings',
      target: 'notif-settings',
      title: 'שום דבר לא מתפספס',
      body: (
        <>
          <B>כדאי להפעיל התראות</B>: תזכורת לפני המשחק הקרוב אם לא הימרת עליו, והודעה
          כשמגיבים על ההימורים שלך. אפשר להוסיף גם גולים ותוצאות.
        </>
      )
    },
    {
      id: 'settings-tabs',
      tab: 'settings',
      target: 'settings-tabs',
      title: 'עוד בהגדרות',
      body: (
        <>
          ערכת נושא של הקבוצה שלך. ובחשבון: <B>נתונים מורחבים</B> - פצועים,
          הרכבים וטרנדים לכל משחק.
        </>
      )
    },
    {
      id: 'done',
      tab: 'betting',
      title: 'יאללה, בהצלחה! 🎉',
      body: <>אחרי כל שבוע מחכה לך <B>סיפור השבוע</B> שלי. ואני תמיד זמין ב-<B>הגדרות ← חשבון</B>.</>,
      cta: 'יאללה, להמר!'
    }
  ];

  // אין שבוע פעיל עם משחקים - אין מה להאיר במסך ההימורים. שלבי ההימור
  // מתכנסים לכרטיס אחד
  if (!week || !week.active || !hasMatches) {
    const howTo = {
      id: 'howto',
      tab: 'betting',
      title: 'איך מהמרים',
      body: (
        <>
          כשנפתח שבוע, מקלידים תוצאה לכל משחק <B>והיא נשמרת לבד</B>.{' '}
          {perMatch ? 'כל משחק נסגר כשהוא מתחיל.' : 'ההימורים נסגרים עם המשחק הראשון.'}
          {' '}<B>בול = 3 נקודות, כיוון = נקודה.</B>
        </>
      )
    };
    const i = steps.findIndex((x) => BETTING.has(x.id));
    return [...steps.slice(0, i), howTo, ...steps.filter((x, k) => k > i && !BETTING.has(x.id))];
  }
  // כללים מיוחדים דלוקים - מסבירים אותם מיד אחרי "ככה צוברים נקודות"
  if (rules) steps.splice(steps.findIndex((x) => x.id === 'points') + 1, 0, rulesStep(rules));
  return steps;
};

// כללי ליגה מיוחדים (בוסט, בול במשחק שערים) - רק כשהם דלוקים בשבוע הזה
const rulesStep = (rules) => ({
  id: 'rules',
  tab: 'betting',
  target: ['rules-strip', 'match-card'],
  title: '🎲 כללים מיוחדים בליגה',
  body: (
    <>
      {rules.boost && <>🚀 <B>משחק בוסט:</B> לוחצים על <B>🚀 בוסט</B> במשחק אחד בשבוע, והנקודות בו <B>×{rules.boost.multiplier}</B>. אפשר לבחור מראש ולהעביר עד שמשחק הבוסט מתחיל.<br /></>}
      {rules.bigExact && <>🎯 <B>בול במשחק שערים:</B> בול במשחק עם {rules.bigExact.minGoals} שערים ומעלה שווה <B>{rules.bigExact.points} נקודות</B> במקום 3.<br /></>}
      {rules.contrarian && <>🐺 <B>נגד הזרם:</B> מי שהימר לבד על ניצחון של קבוצה, כשכל השאר הימרו נגדה, ובסוף צדק - מקבל <B>+{rules.contrarian.points}</B>.<br /></>}
      {rules.extraTime && <>⏳ <B>הימור הארכה:</B> הימרת תיקו במשחק נוקאאוט? לוחצים על <B>ואם תהיה הארכה?</B> ומנחשים גם את התוצאה אחרי 120 דקות. בול = <B>+{rules.extraTime.points}</B>.<br /></>}
      <B>ⓘ חוקים</B> בפס הזה מזכיר הכל.
    </>
  )
});

// סיור קצר כשהודלקו כללים מיוחדים בליגה (גם למי שכבר עשה את הסיור המלא).
// המפתח תלוי בכללים, כדי שכלל שנוסף אחר כך יוצג שוב
export const rulesTourKey = (rules) => (rules ? `rules_tour_v1:${rules.boost ? 'b' : ''}${rules.bigExact ? 'e' : ''}${rules.contrarian ? 'c' : ''}${rules.extraTime ? 'x' : ''}` : null);
export const buildRulesSteps = (rules) => [
  { id: 'rules-intro', tab: 'betting', title: 'יש כללים חדשים בליגה! 🎲', body: <>מנהל הליגה הדליק כללים מיוחדים שיכולים להקפיץ לך את הניקוד. חצי דקה ואתה בפנים.</>, cta: 'יאללה' },
  rulesStep(rules),
  { id: 'rules-done', tab: 'betting', title: 'בהצלחה! 🍀', body: <>את כל הסיור אפשר לראות שוב ב-<B>הגדרות ← חשבון</B>.</>, cta: 'סגור' }
];

// "מה חדש" - למי שכבר עשה את הסיור: רק מה שחדש או זז ממקומו
export const WHATS_NEW_ID = 'whatsnew_2026_12_hall';
export const buildWhatsNewSteps = ({ week } = {}) => {
  const perMatch = week ? lockModeOf(week) === 'match' : true;
  return [
    {
      id: 'new-intro',
      tab: 'betting',
      title: 'יש חדש! 👀',
      body: <>נפתח <B>היכל התהילה</B> של הליגה. אראה לך איפה.</>,
      cta: 'יאללה'
    },
    HALL_STEP,
    {
      id: 'new-done',
      tab: 'betting',
      title: 'זהו! 🎉',
      body: <>את כל הסיור אפשר לראות שוב ב-<B>הגדרות ← חשבון</B>.</>,
      cta: 'סגור'
    }
  ];
};
