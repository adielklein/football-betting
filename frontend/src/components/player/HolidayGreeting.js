import { useEffect } from 'react';
import { currentHoliday, HOLIDAYS } from '../../services/holidays';
import { goliPop } from '../../services/goliPop';

// בפתיחה הראשונה בכל חג גולי קופץ מחופש עם ברכה - פעם אחת לכל חג במכשיר
// (services/holidays.js). מחכה עד שהסיור נגמר, כדי לא לקפוץ באמצע
const KEY = 'goli_holiday_greeted';

export default function HolidayGreeting({ blocked }) {
  useEffect(() => {
    if (blocked) return undefined;
    const h = currentHoliday();
    if (!h || !HOLIDAYS[h.key]) return undefined;
    let seen = '';
    try { seen = localStorage.getItem(KEY) || ''; } catch (e) { /* בלי אחסון */ }
    if (seen === h.id) return undefined;
    const t = setTimeout(() => {
      try { localStorage.setItem(KEY, h.id); } catch (e) { /* בלי אחסון */ }
      goliPop({ mood: 'idle', text: HOLIDAYS[h.key].title, sub: HOLIDAYS[h.key].sub, ms: 6500 });
    }, 2500);
    return () => clearTimeout(t);
  }, [blocked]);
  return null;
}
