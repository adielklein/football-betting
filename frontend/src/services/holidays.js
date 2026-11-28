// חגים: בימים האלה גולי מתחפש (components/GoliSprite.js) ובפתיחה הראשונה
// בחג קופץ עם ברכה (components/player/HolidayGreeting.js).
//
// התאריכים לפי לוח השנה העברי בישראל (נבדקו מול @hebcal/core), כולל ערב
// החג. מתחילים בתאריך הראשון ועד סוף היום של האחרון, בשעון המקומי.
const RANGES = {
  hanukkah: [['2026-12-04', '2026-12-12'], ['2027-12-24', '2028-01-01'], ['2028-12-12', '2028-12-20'], ['2029-12-01', '2029-12-09'], ['2030-12-20', '2030-12-28']],
  purim: [['2027-03-22', '2027-03-24'], ['2028-03-11', '2028-03-13'], ['2029-02-28', '2029-03-02'], ['2030-03-18', '2030-03-20']],
  pesach: [['2027-04-21', '2027-04-28'], ['2028-04-10', '2028-04-17'], ['2029-03-30', '2029-04-06'], ['2030-04-17', '2030-04-24']],
  atzmaut: [['2027-05-11', '2027-05-12'], ['2028-05-01', '2028-05-02'], ['2029-04-18', '2029-04-19'], ['2030-05-07', '2030-05-08']],
  lagbaomer: [['2027-05-24', '2027-05-25'], ['2028-05-13', '2028-05-14'], ['2029-05-02', '2029-05-03'], ['2030-05-20', '2030-05-21']],
  shavuot: [['2027-06-10', '2027-06-11'], ['2028-05-30', '2028-05-31'], ['2029-05-19', '2029-05-20'], ['2030-06-06', '2030-06-07']],
  roshhashana: [['2027-10-01', '2027-10-03'], ['2028-09-20', '2028-09-22'], ['2029-09-09', '2029-09-11'], ['2030-09-27', '2030-09-29']]
};

export const HOLIDAYS = {
  hanukkah: { title: 'חג חנוכה שמח! 🕎', sub: 'שכל ההימורים ייצאו מתוקים כמו סופגנייה' },
  purim: { title: 'פורים שמח! 🎭', sub: 'גם אני התחפשתי השנה... לכדורסל' },
  pesach: { title: 'חג פסח שמח! 🍷', sub: 'מצאתי מקום מעולה להחביא את האפיקומן' },
  atzmaut: { title: 'חג עצמאות שמח! 🇮🇱', sub: 'החלפתי צבעים לכבוד החג' },
  lagbaomer: { title: 'ל"ג בעומר שמח! 🔥', sub: 'מרשמלו על האש, ותוצאות על הכוונת' },
  shavuot: { title: 'חג שבועות שמח! 💦', sub: 'מישהו כבר הספיק להרטיב אותי...' },
  roshhashana: { title: 'שנה טובה ומתוקה! 🍎', sub: 'שתהיה שנה מלאה בבולים' },
  newyear: { title: 'שנה אזרחית טובה! 🪩', sub: 'שהשנה החדשה תביא הרבה בולים' }
};

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// { key, year } של החג ביום הזה, או null. year מבדיל בין אותו חג בשנים שונות
// (ברכה פעם אחת בכל חג)
export const holidayOn = (date = new Date()) => {
  const day = ymd(date);
  const m = date.getMonth(), dd = date.getDate();
  if ((m === 11 && dd === 31) || (m === 0 && dd === 1)) return { key: 'newyear', id: `newyear-${m === 11 ? date.getFullYear() + 1 : date.getFullYear()}` };
  for (const [key, list] of Object.entries(RANGES)) {
    for (const [a, b] of list) if (day >= a && day <= b) return { key, id: `${key}-${a}` };
  }
  return null;
};

// לבדיקה בסביבת הניסוי: ‎?holiday=purim בכתובת (נשמר עד סגירת הלשונית),
// ‎?holiday=off מבטל
const override = () => {
  try {
    const q = new URLSearchParams(window.location.search).get('holiday');
    if (q) sessionStorage.setItem('goli_holiday', q);
    const v = sessionStorage.getItem('goli_holiday');
    if (v === 'off') return null;
    if (v && HOLIDAYS[v]) return { key: v, id: `${v}-preview` };
  } catch (e) { /* בלי אחסון */ }
  return undefined;
};

export const currentHoliday = () => {
  const o = typeof window !== 'undefined' ? override() : undefined;
  return o !== undefined ? o : holidayOn(new Date());
};
