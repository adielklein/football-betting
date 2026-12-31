// מה לעשות כשהפעלת ההתראות נכשלה, לפי הדפדפן. בדפדפן של סמסונג הטלפון לפעמים
// לא מציג בכלל את חלון ההרשאה, וההוראות של כרום לא עוזרות שם.
export const isSamsungBrowser = (ua) => /SamsungBrowser/i.test(String(ua || ''));

/** צעדים להצגה מתחת לכפתור, או null כשמספיקה ההודעה הרגילה */
export function pushHelp(ua, step) {
  if (!isSamsungBrowser(ua) || !['permission', 'subscribe'].includes(step)) return null;
  return {
    title: 'הטלפון לא אישר את ההתראות',
    steps: [
      'הגדרות הטלפון ← אפליקציות ← "הימורי כדורגל" (או Gamball) ← התראות ← להפעיל',
      'אותו דבר גם באפליקציה Samsung Internet',
      'לסגור את האפליקציה לגמרי, לפתוח ולנסות שוב',
      'עדיין לא עובד? להסיר את האפליקציה, לפתוח את האתר בכרום ולהתקין משם. ההימורים שמורים'
    ]
  };
}
