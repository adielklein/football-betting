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

// כמה מסכים ראו מסיפור השבוע / מהסיכום (StoryViewer)
export const reportStoryProgress = ({ kind, ref, total, seen, open }) => {
  try {
    fetch(`${API_URL}/activity/story-progress`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, ref, total, seen, open: !!open }), keepalive: true
    }).catch(() => {});
  } catch (e) { /* בלי דיווח */ }
};
