import { useEffect, useState } from 'react';
import { API_URL } from '../config';
import { missingGoals } from './goalReplay';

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
    let gone = false;
    fetch(`${API_URL}/external/goals/${weekId}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!gone && d && !Array.isArray(d)) setState({ weekId, data: d }); }).catch(() => {});
    return () => { gone = true; };
  }, [weekId, active, goals, again]);

  useEffect(() => {
    if (!missing || !active || !weekId) return undefined;
    const t = setInterval(() => { if (!document.hidden) setAgain((x) => x + 1); }, RETRY_MS);
    return () => clearInterval(t);
  }, [missing, active, weekId]);
  return data;
}
