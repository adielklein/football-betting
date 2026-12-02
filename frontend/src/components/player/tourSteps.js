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
const BETTING = new Set(['week', 'countdown', 'score', 'points', 'stats']);

export const buildTourSteps = ({ week, hasMatches = true, user, onProfileChange } = {}) => {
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
      body: <>כאן רק משחקים שעוד אפשר להמר עליהם, וכמה מהם כבר מילאת. <B>📅 ליומן</B> מוסיף את המשחקים ליומן של הטלפון, עם תזכורת.</>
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
    {
      id: 'allbets',
      tab: 'allbets',
      target: 'tab-allbets',
      title: 'מה אחרים הימרו',
      body: perMatch
        ? <>משחק שהתחיל עובר לכאן: רואים מה כולם הימרו, <B>אם ההימור שלך בול כרגע</B> וכמה הוא שווה, ואפשר <B>להגיב באימוג'י</B> 😂🔥</>
        : <>כשההימורים נסגרים המשחקים עוברים לכאן: רואים מה כולם הימרו, <B>אם ההימור שלך בול כרגע</B>, ואפשר <B>להגיב באימוג'י</B> 😂🔥</>
    },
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
    {
      id: 'history',
      tab: 'history',
      target: 'tab-history',
      title: 'היסטוריה',
      body: <>כל השבועות הקודמים: מה הימרת ומה יצא.</>
    },
    {
      id: 'mystats',
      tab: 'stats',
      target: ['wrapped', 'stats-sections', 'tab-stats'],
      title: 'הסטטיסטיקה שלך',
      body: <><B>🎁 Gamball Wrapped</B> - הסיכום שלך לחודש ולעונה: בולים, הקבוצה שהכי עובדת לך והתואר שלך. ומתחת - רצפים והניקוד לאורך העונה.</>
    },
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
  return steps;
};
