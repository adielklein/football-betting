import { API_URL } from '../config';

// הליגה הפרטית הנוכחית באפליקציה. נשלחת בכל בקשה לשרת (X-League -
// services/attachUserHeader.js), והשרת בודק שהמשתמש באמת חבר בה.
const KEY = 'current_league';
const PENDING = 'pending_join';

export const getLeague = () => {
  try { return localStorage.getItem(KEY) || null; } catch (e) { return null; }
};

// פאנל הניהול ב"כל הליגות יחד": מסכים שהנתונים בהם שונים מליגה לליגה (שבוע,
// הימורים, שחקנים) מציגים ליגה אחת שבוחרים בהם. הבחירה הזו נשלחת לשרת רק
// בזמן שמסך כזה פתוח, בלי לשנות את "עובדים על"
let viewLeague = null;
export const setViewLeague = (id) => { viewLeague = id || null; };
export const getRequestLeague = () => getLeague() || viewLeague;

export const setLeague = (id) => {
  try {
    if (id) localStorage.setItem(KEY, String(id));
    else localStorage.removeItem(KEY);
  } catch (e) { /* בלי אחסון - השרת יבחר לבד */ }
};

// מעבר לליגה אחרת: נשמר בשרת לפעם הבאה, והאפליקציה נטענת מחדש - כל מסך
// מתחיל נקי מנתוני הליגה הקודמת
// tab: לשונית לפתוח אחרי המעבר (למשל 'manage' מיד אחרי פתיחת ליגה)
export const switchLeague = async (id, { tab } = {}) => {
  setLeague(id);
  try {
    await fetch(`${API_URL}/private-leagues/select`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id })
    });
  } catch (e) { /* הבחירה נשמרה במכשיר */ }
  if (tab) window.location.hash = `#/${tab}`;
  window.location.reload();
};

// קישור הזמנה: ‎/?join=CODE. נשמר עד שמשתמשים בו (גם אם צריך קודם להירשם)
export const takeJoinCodeFromUrl = () => {
  try {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('join');
    if (code) {
      sessionStorage.setItem(PENDING, code.trim().toUpperCase());
      url.searchParams.delete('join');
      window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
    }
  } catch (e) { /* בלי קישור */ }
  return getPendingJoin();
};
export const getPendingJoin = () => {
  try { return sessionStorage.getItem(PENDING) || null; } catch (e) { return null; }
};
export const clearPendingJoin = () => {
  try { sessionStorage.removeItem(PENDING); } catch (e) { /* כלום */ }
};

export const inviteLink = (code) => `${window.location.origin}/?join=${encodeURIComponent(code)}`;

export const leagueImageUrl = (lg) => (lg && lg.imageVersion
  ? `${API_URL}/private-leagues/${lg._id}/image?v=${lg.imageVersion}`
  : null);
