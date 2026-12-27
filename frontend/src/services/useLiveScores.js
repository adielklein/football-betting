import { useEffect, useRef, useState } from 'react';
import { goalTimestamps, goalScorers } from './liveNumbers';
import { SCORES_UPDATED } from './scoresVersion';
import { API_URL as API_BASE } from '../config';

// מצב חי לשבוע: תוצאה ודקת משחק, מתעדכן כל עוד יש משחק שמתנהל.
//
// הקצב לא קבוע בכוונה. כשמשחק באמת רץ מרעננים כל דקה, וכשאין כלום בודקים
// לעיתים רחוקות - אין טעם להעיר את השרת בשביל מסך שאין בו מה להזיז.
// כשהאפליקציה ברקע לא מרעננים בכלל, ומרעננים מיד עם החזרה אליה.

const LIVE_INTERVAL_MS = 60 * 1000;
// משחק "חי" שלא התעדכן כל כך הרבה זמן כבר לא מוצג כחי עד שתגיע תשובה
const STALE_MS = 5 * 60 * 1000;
const IDLE_INTERVAL_MS = 10 * 60 * 1000;

const API_URL = API_BASE;

/**
 * @param weekId השבוע
 * @param active false כשהמסך מוסתר (לשונית אחרת). הנתונים נשמרים, רק
 *               הבדיקות נעצרות - ומתחדשות מיד כשחוזרים
 */
export default function useLiveScores(weekId, active = true) {
  const [byMatchId, setByMatchId] = useState({});
  const [anyLive, setAnyLive] = useState(false);
  // מתי נכנס שער בכל משחק. חותמת הזמן היא שמפעילה את ההבזק מחדש,
  // ולכן שני שערים ברצף מהבהבים פעמיים ולא פעם אחת ארוכה.
  const [goalAt, setGoalAt] = useState({});
  // מי הבקיע בכל משחק (צד וזמן) - לקפיצת החולצה של הקבוצה המבקיעה
  const [goalBy, setGoalBy] = useState({});
  const lastGames = useRef({});
  const lastOk = useRef(Date.now());

  // החלפת שבוע מאפסת. הסתרת המסך לא - בחזרה רואים את מה שהיה, ומתעדכנים
  useEffect(() => {
    setByMatchId({});
    setAnyLive(false);
    setGoalAt({});
    setGoalBy({});
    lastGames.current = {};
  }, [weekId]);

  useEffect(() => {
    if (!weekId || !active) return undefined;

    let cancelled = false;
    let timer = null;

    const schedule = (live) => {
      clearTimeout(timer);
      timer = setTimeout(run, live ? LIVE_INTERVAL_MS : IDLE_INTERVAL_MS);
    };

    const run = async () => {
      if (cancelled) return;
      if (document.hidden) { schedule(false); return; }

      if (Date.now() - lastOk.current > STALE_MS) {
        setByMatchId((prev) => (Object.values(prev).some((g) => g.status === 'live')
          ? Object.fromEntries(Object.entries(prev).filter(([, g]) => g.status !== 'live')) : prev));
        setAnyLive(false);
      }

      try {
        const res = await fetch(`${API_URL}/external/live/${weekId}`);
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (cancelled) return;
        lastOk.current = Date.now();

        const map = {};
        (data.games || []).forEach((g) => { map[g.matchId] = g; });
        // הסריקה הקודמת נלכדת עכשיו: פונקציות העדכון של setState רצות מאוחר
        // יותר (ברינדור), ואז lastGames כבר מצביע על הסריקה הנוכחית - וכל גול
        // היה נראה כ"אותה תוצאה" ולא נתפס
        const before = lastGames.current;
        setGoalAt((prev) => goalTimestamps(before, map, prev));
        setGoalBy((prev) => goalScorers(before, map, prev));
        lastGames.current = map;
        setByMatchId(map);
        setAnyLive(!!data.live);
        schedule(!!data.live);
      } catch (err) {
        // מצב חי הוא תוספת ולא תלות - נכשל בשקט וננסה שוב
        if (!cancelled) schedule(false);
      }
    };

    const onVisible = () => { if (!document.hidden) run(); };
    document.addEventListener('visibilitychange', onVisible);
    // הניקוד התעדכן (משחק נגמר) - סורקים מיד, כדי שהתג החי לא יישאר "90+4"
    // עד הסריקה הבאה בעוד דקה
    window.addEventListener(SCORES_UPDATED, onVisible);
    run();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(SCORES_UPDATED, onVisible);
    };
  }, [weekId, active]);

  return { liveByMatchId: byMatchId, anyLive, goalAtByMatchId: goalAt, goalByMatchId: goalBy };
}
