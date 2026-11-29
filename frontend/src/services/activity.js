import { API_URL } from '../config';

// יומן פעילות שחקנים (בשרת: services/activityLog.js). דיווח שקט - תקלה לא
// מפריעה לשום דבר. השרת רושם פתיחה לכל היותר פעם בשעה לכל שחקן
export const reportActivity = (kind, extra = {}) => {
  try {
    fetch(`${API_URL}/activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, ...extra }),
      keepalive: true
    }).catch(() => {});
  } catch (e) { /* בלי דיווח */ }
};
