import { API_URL } from '../config';
import { getToken, setToken } from './authSession';
import { getLeague, setLeague } from './leagueStore';

// צפייה כמשתמש: המנהל הראשי רואה את האפליקציה כמו שחקן או מנהל ליגה.
// הכניסה של המנהל נשמרת בצד, והאפליקציה מתחלפת למשתמש הנצפה עם טוקן
// צפייה (השרת חוסם בו כל שינוי, והוא פג אחרי שעה). "חזרה אליי" משחזר.
const RETURN_KEY = 'view_as_return';

const readReturn = () => {
  try { return JSON.parse(localStorage.getItem(RETURN_KEY) || 'null'); } catch (e) { return null; }
};

export const isViewingAs = () => {
  if (!readReturn()) return false;
  try { return !!JSON.parse(localStorage.getItem('football_betting_user') || 'null')?.viewAs; } catch (e) { return false; }
};

export async function fetchViewLeagues(id) {
  const r = await fetch(`${API_URL}/auth/view-as/${id}/leagues`, { headers: { 'X-League': '' } });
  return r.ok ? r.json() : [];
}

export async function startViewAs(id, leagueId) {
  const r = await fetch(`${API_URL}/auth/view-as`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-League': '' }, body: JSON.stringify({ id, leagueId: leagueId || null })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.user) throw new Error(j.message || 'הצפייה נכשלה');
  // צפייה בתוך צפייה לא אפשרית (השרת חוסם), אבל שומרים רק כניסה אמיתית
  if (!readReturn()) {
    let me = null;
    try { me = JSON.parse(localStorage.getItem('football_betting_user') || 'null'); } catch (e) { /* כלום */ }
    try { localStorage.setItem(RETURN_KEY, JSON.stringify({ user: me, token: getToken(), league: getLeague(), hash: window.location.hash })); } catch (e) { /* כלום */ }
  }
  window.dispatchEvent(new CustomEvent('account-switch', { detail: j.user }));
  // אחרי ההחלפה (שמאפסת את הליגה לשחקן) - הליגה שנבחרה לצפייה
  setLeague(j.leagueId || null);
}

export function endViewAs() {
  const ret = readReturn();
  try { localStorage.removeItem(RETURN_KEY); } catch (e) { /* כלום */ }
  if (!ret || !ret.user || !ret.token) {
    // אין לאן לחזור - יציאה רגילה
    window.dispatchEvent(new CustomEvent('auth:expired', { detail: { reason: 'view-ended' } }));
    return;
  }
  window.dispatchEvent(new CustomEvent('account-switch', { detail: { ...ret.user, viewAs: undefined, token: ret.token } }));
  setLeague(ret.league || null);
  setToken(ret.token);
  if (ret.hash) window.location.hash = ret.hash;
}
