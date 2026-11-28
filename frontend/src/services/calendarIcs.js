// קובץ יומן (iCalendar, ‎.ics) למשחקי השבוע. הטלפון פותח אותו ומציע להוסיף
// את המשחקים ליומן - בלי חשבון, בלי הרשאות ובלי שרת.
// כל משחק: שעתיים מהפתיחה, ההימור שלי (או "עוד לא הימרת") וקישור לאפליקציה.
// UID קבוע למשחק, כך שיומן שתומך בזה מעדכן את האירוע ולא משכפל אותו.

const pad = (n) => String(n).padStart(2, '0');
const utc = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
};
// תווים מיוחדים בטקסט של iCalendar
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// שורות ארוכות מ-75 בתים מקופלות (התקן) - חשוב לעברית, שבה כל אות שני בתים
const fold = (line) => {
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 73) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
};

const MATCH_MS = 2 * 60 * 60 * 1000;

/**
 * @param matches [{ _id, team1, team2, fullDate }]
 * @param bets    { [matchId]: { team1Goals, team2Goals } }
 * @param alarmMin דקות לתזכורת לפני (0 = בלי)
 * @param url     כתובת האפליקציה
 * @param now     רק משחקים שעוד לא התחילו
 */
export const buildIcs = ({ matches = [], bets = {}, alarmMin = 30, url = '', now = Date.now(), stamp = Date.now() }) => {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gamball//HE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const m of matches) {
    const start = new Date(m.fullDate).getTime();
    if (!Number.isFinite(start) || start <= now) continue;
    const bet = bets[m._id];
    const has = bet && bet.team1Goals != null && bet.team1Goals !== '' && bet.team2Goals != null && bet.team2Goals !== '';
    const desc = has
      ? `ההימור שלך: ${m.team1} ${bet.team1Goals} - ${bet.team2Goals} ${m.team2}`
      : 'עוד לא הימרת על המשחק - ההימור נסגר בשריקת הפתיחה';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${m._id}@gamball`,
      `DTSTAMP:${utc(stamp)}`,
      `DTSTART:${utc(start)}`,
      `DTEND:${utc(start + MATCH_MS)}`,
      fold(`SUMMARY:${esc(`⚽ ${m.team1} - ${m.team2}`)}`),
      fold(`DESCRIPTION:${esc(url ? `${desc}\n${url}` : desc)}`),
      ...(url ? [fold(`URL:${url}`)] : [])
    );
    if (alarmMin > 0) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${esc(`${m.team1} - ${m.team2} מתחיל בקרוב`)}`), `TRIGGER:-PT${alarmMin}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
};

export const icsEventCount = (ics) => (ics.match(/BEGIN:VEVENT/g) || []).length;
