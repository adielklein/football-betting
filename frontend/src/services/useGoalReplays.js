import { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { missingGoals } from './goalReplay';
import { WARM_REFRESH } from './warmStart';

const RETRY_MS = 40 * 1000;

// השערים של משחקי השבוע לשידור חוזר: { matchId: { venue, goals } }. נטען כשהשבוע
// נפתח ובכל גול. המיקום מגיע מ-365 קצת אחרי הגול עצמו, ולכן כל עוד חסר שער -
// בודקים שוב כל 40 שניות, רק כשהמסך מוצג. תקלה = פשוט אין כפתורים
export function useGoalReplays(weekId, matches, live, active) {
  const [state, setState] = useState({ weekId: null, data: {} });
  const [again, setAgain] = useState(0);
  const data = state.weekId === weekId ? state.data : {};
  const goals = matches.reduce((n, m) => n + (live?.[m._id]?.team1Goals ?? m.result?.team1Goals ?? 0) + (live?.[m._id]?.team2Goals ?? m.result?.team2Goals ?? 0), 0);
  const missing = missingGoals(matches, live, data);

  useEffect(() => {
    if (!weekId || !active || !goals) return undefined;
    let gone = false, timer = 0;
    const load = (left) => fetch(`${API_URL}/external/goals/${weekId}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { if (!gone && d && !Array.isArray(d)) setState({ weekId, data: d }); })
      .catch(() => { if (!gone && left) timer = setTimeout(() => load(left - 1), 4000); });
    load(2);
    return () => { gone = true; clearTimeout(timer); };
  }, [weekId, active, goals, again]);

  // פתיחה חמה הגישה תשובה שמורה, ומהשרת הגיעה אחרת - לוקחים את החדשה
  useEffect(() => {
    const on = () => setAgain((x) => x + 1);
    window.addEventListener(WARM_REFRESH, on);
    return () => window.removeEventListener(WARM_REFRESH, on);
  }, []);

  useEffect(() => {
    if (!missing || !active || !weekId) return undefined;
    const t = setInterval(() => { if (!document.hidden) setAgain((x) => x + 1); }, RETRY_MS);
    return () => clearInterval(t);
  }, [missing, active, weekId]);
  return data;
}
