// תשלום חודשי - עזרים בלי מסד (נבדקים ב-payments.test.js)

// החודש לפי שעון ישראל, YYYY-MM. ב-1 לחודש בחצות בישראל כבר חודש חדש,
// גם כשבשרת (UTC) עוד היום הקודם
const monthKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  return `${y}-${m}`;
};

const validMonth = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));

// קישור לתשלום: רק https, עד 300 תווים. ריק = אין תשלום בליגה.
// מחזיר '' לריק, null ללא תקין
const cleanPayLink = (v) => {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (s.length > 300) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch (e) {
    return null;
  }
};

module.exports = { monthKey, validMonth, cleanPayLink };
