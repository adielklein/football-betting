import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { api } from '../../services/api';
import { applyTheme } from '../../themes';
import PlayerHeader from './PlayerHeader';
import { StadiumBackdrop } from '../StadiumDecor';
import BettingInterface from './BettingInterface';
import Leaderboard from './Leaderboard';
import AllBetsViewer from './AllBetsViewer';
import PlayerStats from './PlayerStats';
import SettingsView from './SettingsView';
import ErrorBoundary from '../ErrorBoundary';
import { confirmLeave } from '../../services/unsavedGuard';
import useTabRoute from '../../services/useTabRoute';
import { useLocation, useNavigate } from 'react-router-dom';
import useSwipeNav from '../../services/useSwipeNav';
import BottomNav from './BottomNav';
import { stepTab } from '../../services/swipeNav';
import { syncPushSubscription } from '../../services/pushSync';
import { isViewingAs } from '../../services/viewAs';
import { API_URL as API_BASE } from '../../config';
import Walkthrough from '../Walkthrough';
import GoliPop from '../GoliPop';
import GoliSprite from '../GoliSprite';
import GoliWeeklySummary from './GoliWeeklySummary';
import HolidayGreeting from './HolidayGreeting';
import { reportActivity } from '../../services/activity';
import { LeagueSwitcherSheet, JoinLeagueSheet, CreateLeagueSheet } from './LeagueSheets';
import ManageView from './ManageView';
import GoliAgent from '../GoliAgent';
import { PayStrip } from './Payments';
import { SwitchAccountButton } from '../LinkedAccounts';
import { getLeague, setLeague, getPendingJoin } from '../../services/leagueStore';
import { WrappedCard, WrappedAuto } from './WrappedEntry';
import { buildTourSteps, buildWhatsNewSteps, buildRulesSteps, rulesTourKey, WHATS_NEW_ID } from './tourSteps';
import { useWeekRules } from './Boost';
import { startScoresWatch, SCORES_UPDATED } from '../../services/scoresVersion';
import { WARM_REFRESH } from '../../services/warmStart';
import { readResume, saveResume } from '../../services/resumeState';
import { SkeletonBetCards } from '../Skeleton';
import { validGuess } from '../../services/extraTime';
import GoliPullRefresh from '../GoliPullRefresh';

// הסיור המודרך נפתח לבד פעם אחת לכל משתמש במכשיר. גרסה בשם המפתח, כדי
// שסיור שהתעדכן משמעותית יוכל להיפתח שוב
const TOUR_KEY = (uid) => `walkthrough_v1:${uid}`;
// בצפייה כמשתמש לא קופץ סיור (זה המכשיר של המנהל, לא של המשתמש)
const tourSeen = (uid) => { if (isViewingAs()) return true; try { return localStorage.getItem(TOUR_KEY(uid)) === '1'; } catch (e) { return true; } };
const markTourSeen = (uid) => { try { localStorage.setItem(TOUR_KEY(uid), '1'); localStorage.setItem(NEW_KEY(uid), '1'); } catch (e) { /* אחסון חסום */ } };
// "מה חדש": סיור קצר על מה שזז ממקומו, למי שכבר עשה את הסיור המלא
const NEW_KEY = (uid) => `${WHATS_NEW_ID}:${uid}`;
const newSeen = (uid) => { if (isViewingAs()) return true; try { return localStorage.getItem(NEW_KEY(uid)) === '1'; } catch (e) { return true; } };
const markNewSeen = (uid) => { try { localStorage.setItem(NEW_KEY(uid), '1'); } catch (e) { /* אחסון חסום */ } };

function PlayerView({ user, onLogout, onThemeChange, onProfileChange }) {
  const [weeks, setWeeks] = useState([]);
  // ליגות פרטיות: הליגות שלי, הנוכחית, והחלונות (בורר / הצטרפות / פתיחה)
  const [leagueInfo, setLeagueInfo] = useState(null);
  const [leagueSheet, setLeagueSheet] = useState(() => (getPendingJoin() ? 'join' : null));
  const leaguesAlive = useRef(true);
  const loadLeagues = () => {
    fetch(`${API_BASE}/private-leagues/mine`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        // תשובה לא צפויה (שרת ישן, תקלה) - ממשיכים בלי ליגות, כמו קודם
        if (!leaguesAlive.current || !j || !Array.isArray(j.leagues)) return;
        setLeagueInfo(j);
        // הליגה שהשרת בחר - נשמרת במכשיר, כדי שכל בקשה תישא אותה
        if (j.current && getLeague() !== String(j.current)) setLeague(j.current);
      })
      .catch(() => {});
  };
  useEffect(() => {
    leaguesAlive.current = true;
    loadLeagues();
    return () => { leaguesAlive.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const open = (e) => setLeagueSheet(e.detail || 'switch');
    window.addEventListener('open-league-sheet', open);
    return () => window.removeEventListener('open-league-sheet', open);
  }, []);
  const currentLeague = leagueInfo?.leagues?.find((l) => String(l._id) === String(leagueInfo.current)) || null;
  const [selectedWeek, setSelectedWeek] = useState(null);
  const [matches, setMatches] = useState([]);
  const [bets, setBets] = useState({});
  const [leaderboard, setLeaderboard] = useState([]);
  // יש משחקים שהתחילו (חי / הסתיימו) - מדווח מתוך לשונית ההימורים
  const [hasStarted, setHasStarted] = useState(false);
  // הלשונית נגזרת מהכתובת, כדי שכפתור "חזור" יחזור ללשונית הקודמת
  // במקום לצאת מהאפליקציה, ושרענון או קישור ינחתו במקום הנכון.
  // הלשוניות הנראות בסרגל. ההגדרות אינן ביניהן - הן מסך שלם שנפתח
  // מגלגל השיניים בכותרת, ולכן אין סיבה שיגזלו מקום בסרגל צר ממילא
  // "כל ההימורים" כבר אינו לשונית: משחקים שהתחילו מופיעים בהימורים, מתחת לפתוחים
  const VISIBLE_TABS = ['betting', 'leaderboard', 'stats'];
  // ניהול - רק למנהל הליגה הנוכחית (הלשונית מופיעה בסרגל רק לו)
  const TAB_KEYS = [...VISIBLE_TABS, 'settings', 'manage'];
  // מסך הפתיחה הוא העדפה של המשתמש. לשונית שנשמרה ואינה קיימת יותר
  // נופלת להימורים, כדי שהעדפה ישנה לא תוביל למסך ריק
  // היסטוריה כבר אינה לשונית (היא בתוך סטטיסטיקה), ומי שבחר בה נוחת שם
  const savedTab = user?.defaultTab === 'history' ? 'stats' : user?.defaultTab === 'allbets' ? 'betting' : user?.defaultTab;
  const preferredTab = VISIBLE_TABS.includes(savedTab) ? savedTab : 'betting';
  // קישורים ישנים (התראות שכבר נשלחו) ל"כל ההימורים" נוחתים בהימורים,
  // עם השבוע והמשחק שבכתובת
  const location = useLocation();
  const navigate = useNavigate();
  const legacyAllBets = /^\/allbets(\/|$)/.test(location.pathname);
  useLayoutEffect(() => {
    if (legacyAllBets) navigate(`/betting${location.search}`, { replace: true });
  }, [legacyAllBets, location.search, navigate]);
  const [activeTab, setActiveTab] = useTabRoute(
    TAB_KEYS,
    preferredTab,
    { onBeforeChange: () => confirmLeave(), scrollToTop: false }
  );

  // יומן פעילות: פתיחת האפליקציה וחזרה אליה מהרקע (השרת רושם פעם בשעה לכל היותר)
  useEffect(() => {
    const standalone = (() => { try { return window.matchMedia('(display-mode: standalone)').matches || !!window.navigator.standalone; } catch (e) { return false; } })();
    reportActivity('app_open', { standalone });
    const onVis = () => { if (document.visibilityState === 'visible') reportActivity('app_open', { standalone }); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // מאיפה נכנסנו להגדרות, כדי שגלגל השיניים יחזיר לשם. אין במסך הזה
  // כפתור חזרה, ולחיצה שנייה על אותו כפתור היא הדרך הטבעית לצאת
  const lastVisibleTab = useRef('betting');
  useEffect(() => {
    if (activeTab !== 'settings') lastVisibleTab.current = activeTab;
  }, [activeTab]);

  const toggleSettings = () => {
    goTab(activeTab === 'settings' ? lastVisibleTab.current : 'settings');
  };

  // החלקה בין לשוניות. עוברת דרך setActiveTab ולא דרך הניווט ישירות, ולכן
  // אזהרת "הימור לא שמור" חלה עליה בדיוק כמו על לחיצה על לשונית.
  const swipe = useSwipeNav((intent) => {
    const next = stepTab(VISIBLE_TABS, activeTab, intent);
    if (next) goTab(next);
  });

  // מאיזה צד המסך החדש נכנס. נגזר מהמרחק בין הלשוניות, ולכן גם לחיצה על
  // לשונית רחוקה מקבלת את הכיוון הנכון.
  const previousTab = useRef(activeTab);
  const tabDelta = TAB_KEYS.indexOf(activeTab) - TAB_KEYS.indexOf(previousTab.current);
  useEffect(() => { previousTab.current = activeTab; }, [activeTab]);
  const [loading, setLoading] = useState(true);

  const API_URL = API_BASE;

  useEffect(() => {
    applyTheme(user);
  }, [user, user?.theme]);

  // סנכרון מנוי ההתראות בכל פתיחה, מכל מסך. קודם זה קרה כתופעת לוואי של
  // כרטיס ההגדרות שהיה מורכב מעל כל מסך; משהוא עבר לדף ההגדרות, הסנכרון
  // עבר איתו והפסיק לרוץ למי שלא נכנס לשם
  useEffect(() => {
    syncPushSubscription(user);
  }, [user]);

  useEffect(() => {
    loadData();
  }, []);

  // silent: רענון ברקע של מה שכבר מוצג, בלי מסך טעינה
  const loadData = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);

      const [weeksData, leaderboardResponse] = await Promise.all([
        api.getWeeks(),
        fetch(`${API_URL}/scores/leaderboard`)
      ]);

      setWeeks(Array.isArray(weeksData) ? weeksData : []);

      const leaderData = await leaderboardResponse.json();
      const playersOnly = leaderData.filter(entry =>
        entry.user && entry.user.role !== 'admin'
      );
      setLeaderboard(playersOnly);

      if (weeksData && weeksData.length > 0) {
        const activeUnlockedWeek = weeksData.find(w => {
          if (!w || !w.active || w.locked) return false;
          if (w.lockTime) {
            const lockTime = new Date(w.lockTime);
            const now = new Date();
            if (now >= lockTime) return false;
          }
          return true;
        });

        if (activeUnlockedWeek && activeUnlockedWeek._id) {
          setSelectedWeek(activeUnlockedWeek);
          await loadWeekData(activeUnlockedWeek._id);
        } else {
          setSelectedWeek(null);
          setMatches([]);
          setBets({});
        }
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadWeekData = async (weekId) => {
    if (!weekId) return;

    try {
      const [matchesData, betsData] = await Promise.all([
        api.getMatches(weekId),
        api.getUserBets(user.id, weekId)
      ]);

      setMatches(Array.isArray(matchesData) ? matchesData : []);

      const betsObj = {};
      if (Array.isArray(betsData)) {
        betsData.forEach(bet => {
          if (bet && bet.matchId && bet.matchId._id) {
            betsObj[bet.matchId._id] = bet.extraTime ? { ...bet.prediction, extraTime: bet.extraTime } : bet.prediction;
          }
        });
      }
      setBets(betsObj);
    } catch (error) {
      console.error('Error loading week data:', error);
      setMatches([]);
      setBets({});
    }
  };

  const refreshLeaderboard = async () => {
    try {
      const leaderboardResponse = await fetch(`${API_URL}/scores/leaderboard`);
      const leaderData = await leaderboardResponse.json();
      const playersOnly = leaderData.filter(entry =>
        entry.user && entry.user.role !== 'admin'
      );
      setLeaderboard(playersOnly);
    } catch (error) {
      console.error('Error refreshing leaderboard:', error);
    }
  };

  // משחק הסתיים בזמן שהאפליקציה פתוחה: השרת חישב ניקוד חדש - הטבלה הכללית
  // מתרעננת בשקט (שאר הטבלאות - דרך useReturnRefresh)
  useEffect(() => startScoresWatch(API_URL), []);
  useEffect(() => {
    const onScores = () => refreshLeaderboard();
    window.addEventListener(SCORES_UPDATED, onScores);
    return () => window.removeEventListener(SCORES_UPDATED, onScores);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // משיכה למטה לרענון: כל המסכים מתרעננים בשקט (אותו אירוע של "הניקוד
  // השתנה" - useReturnRefresh, הכותרת, התוצאות החיות), ובנוסף המחזורים,
  // ההימורים והליגות. גולי ממשיך להתגלגל עד שהנתונים חזרו
  const contentRef = useRef(null);
  const pullRefresh = async () => {
    window.dispatchEvent(new CustomEvent(SCORES_UPDATED, { detail: { source: 'pull' } }));
    loadLeagues();
    await loadData({ silent: true });
  };

  // פתיחה חמה: המסך עלה מהנתונים השמורים, והשרת החזיר משהו אחר - מרעננים
  // בשקט את המחזורים, ההימורים והליגות (services/warmStart.js)
  useEffect(() => {
    const onWarm = () => { loadData({ silent: true }); loadLeagues(); };
    window.addEventListener(WARM_REFRESH, onWarm);
    return () => window.removeEventListener(WARM_REFRESH, onWarm);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleBetUpdate = async () => {
    if (selectedWeek && selectedWeek._id) {
      await loadWeekData(selectedWeek._id);
      await refreshLeaderboard();
    }
  };

  // שמירה אוטומטית של הימור: מעדכנים רק אותו במקום לטעון את כל השבוע
  // והטבלה מחדש אחרי כל הקלדה. הניקוד לא משתנה מהימור, רק מתוצאה.
  const handleBetSaved = (matchId, prediction) => {
    setBets((prev) => {
      const next = { ...(prev[matchId] || {}), ...prediction };
      // ניחוש ההארכה נמחק בשרת כשההימור החדש כבר לא מתאים לו
      if (next.extraTime && !validGuess(next, next.extraTime)) delete next.extraTime;
      return { ...prev, [matchId]: next };
    });
  };

  // === לשוניות שנשארות טעונות ===
  // לשונית נבנית בביקור הראשון ונשארת בזיכרון, מוסתרת כשעוברים לאחרת. כך
  // מעבר בין לשוניות מיידי, בלי ספינר, והבחירות (שבוע, משחק פתוח, מיקום
  // גלילה) נשמרות. כל לשונית מרעננת את עצמה ברקע כשחוזרים אליה אחרי זמן
  // (useReturnRefresh), ולשונית מוסתרת לא בודקת תוצאות חיות.
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([activeTab]));
  useEffect(() => {
    setVisitedTabs((prev) => (prev.has(activeTab) ? prev : new Set(prev).add(activeTab)));
  }, [activeTab]);

  // מיקום הגלילה של כל לשונית. נשמר ברגע היציאה ממנה ומוחזר בחזרה אליה
  const scrollByTab = useRef({});
  const goTab = (key) => {
    scrollByTab.current[activeTab] = window.scrollY;
    setActiveTab(key);
  };
  useLayoutEffect(() => {
    // גלילה אחת בלבד, ורק אם המיקום באמת שונה
    const target = scrollByTab.current[activeTab] || 0;
    if (Math.abs(window.scrollY - target) > 1) window.scrollTo(0, target);
  }, [activeTab]);

  // === המשך מאיפה שעצרתי (services/resumeState.js) ===
  // iOS סוגר את האפליקציה כמעט מיד ברקע. המסך הנוכחי ומיקום הגלילה נשמרים
  // במכשיר, וכשהיא נפתחת מחדש תוך זמן קצר - חוזרים בדיוק לשם
  const resumeUid = user?._id || user?.id;
  useEffect(() => {
    if (!isViewingAs()) saveResume(resumeUid, { hash: window.location.hash });
  }, [location.pathname, location.search, resumeUid]);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  useEffect(() => {
    const save = () => {
      if (isViewingAs()) return;
      const tab = activeTabRef.current;
      scrollByTab.current[tab] = window.scrollY;
      saveResume(resumeUid, { hash: window.location.hash, scroll: { ...scrollByTab.current } });
    };
    const onVis = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', save);
    };
  }, [resumeUid]);
  // החזרת הגלילה, פעם אחת, כשהתוכן עלה. התוכן ממשיך לגדול (תמונות, רשימות
  // שנטענות), ולכן מנסים כמה פעמים עד שהדף ארוך מספיק - ומפסיקים מיד אם
  // המשתמש כבר נגע במסך
  const scrollRestored = useRef(false);
  useEffect(() => {
    if (loading || scrollRestored.current) return undefined;
    scrollRestored.current = true;
    const saved = readResume(resumeUid);
    const target = saved?.scroll?.[activeTab] || 0;
    if (saved?.scroll) scrollByTab.current = { ...saved.scroll };
    if (target < 2) return undefined;
    let stop = false;
    const cancel = () => { stop = true; };
    window.addEventListener('touchstart', cancel, { once: true, passive: true });
    window.addEventListener('wheel', cancel, { once: true, passive: true });
    const started = Date.now();
    const step = () => {
      if (stop) return;
      window.scrollTo(0, target);
      if (Math.abs(window.scrollY - target) > 2 && Date.now() - started < 2500) setTimeout(step, 120);
    };
    requestAnimationFrame(step);
    return () => {
      stop = true;
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('wheel', cancel);
    };
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // === סיור מודרך ===
  const userId = user?._id || user?.id;
  const [tourOpen, setTourOpen] = useState(false);
  const [whatsNew, setWhatsNew] = useState(false);
  // כללי ליגה מיוחדים בשבוע הזה: סיור קצר עליהם, פעם אחת לכל צירוף כללים
  const weekRules = useWeekRules(selectedWeek?.active ? selectedWeek._id : null);
  const [rulesTour, setRulesTour] = useState(false);
  const rulesKey = userId && rulesTourKey(weekRules) ? `${rulesTourKey(weekRules)}:${userId}` : null;
  const rulesSeen = () => { if (isViewingAs() || !rulesKey) return true; try { return localStorage.getItem(rulesKey) === '1'; } catch (e) { return true; } };
  useEffect(() => {
    // פעם ראשונה: אחרי שהנתונים נטענו, כדי שיהיה מה להאיר
    if (!loading && userId && !tourSeen(userId)) setTourOpen(true);
    else if (!loading && userId && !newSeen(userId)) { setWhatsNew(true); setTourOpen(true); }
    else if (!loading && userId && rulesKey && !rulesSeen()) { setRulesTour(true); setTourOpen(true); }
  }, [loading, userId, rulesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const start = () => { setWhatsNew(false); setRulesTour(false); setTourOpen(true); };
    window.addEventListener('start-walkthrough', start);
    return () => window.removeEventListener('start-walkthrough', start);
  }, []);
  const closeTour = () => {
    setTourOpen(false);
    if (userId) { if (rulesTour) { /* רק הכללים */ } else if (whatsNew) markNewSeen(userId); else markTourSeen(userId); }
    // מי שראה סיור (מלא או של הכללים) כשהכללים דלוקים - כבר שמע עליהם
    if (rulesKey) { try { localStorage.setItem(rulesKey, '1'); } catch (e) { /* אחסון חסום */ } }
    setWhatsNew(false);
    setRulesTour(false);
  };

  const tabAnimation = tabDelta === 0
    ? 'scaleIn 0.2s ease'
    : `${tabDelta > 0 ? 'tabInNext' : 'tabInPrev'} 0.24s ease`;

  const tabPane = (key, node) => {
    const isActive = activeTab === key;
    if (!isActive && !visitedTabs.has(key)) return null;
    return (
      // display:none -> block מפעיל את אנימציית הכניסה מחדש בכל חזרה
      <div key={key} style={{ display: isActive ? 'block' : 'none', animation: isActive ? tabAnimation : undefined }}>
        <ErrorBoundary name={`player:${key}`} resetKey={isActive ? 'shown' : 'hidden'}>
          {node}
        </ErrorBoundary>
      </div>
    );
  };

  const tabs = [
    { key: 'betting', label: 'הימורים', icon: '⚽' },
    { key: 'leaderboard', label: 'טבלה', icon: '🏆' },
    { key: 'stats', label: 'סטטיסטיקה', icon: '📊' },
    ...(currentLeague?.role === 'manager' ? [{ key: 'manage', label: 'ניהול', icon: '🛠' }] : [])
  ];

  const leagueSheets = (
    <>
      {leagueSheet === 'switch' && leagueInfo && (
        <LeagueSwitcherSheet leagues={leagueInfo.leagues} current={leagueInfo.current} canCreate={leagueInfo.canCreate}
          onClose={() => setLeagueSheet(null)} onJoin={() => setLeagueSheet('join')} onCreate={() => setLeagueSheet('create')} />
      )}
      {leagueSheet === 'join' && <JoinLeagueSheet initialCode={getPendingJoin() || ''} onClose={() => setLeagueSheet(null)} />}
      {leagueSheet === 'create' && <CreateLeagueSheet onClose={() => setLeagueSheet(null)} />}
    </>
  );

  // לא חבר באף ליגה (למשל הוצא מהליגה היחידה שלו) - אפשר להצטרף בקוד
  if (leagueInfo && leagueInfo.leagues.length === 0) {
    return (
      <div style={{ padding: '2rem 1.2rem', textAlign: 'center', minHeight: '70vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
        <GoliSprite mood="sad" talk={false} size={96} />
        <h2 style={{ margin: '0.6rem 0 0.2rem', fontSize: 'var(--fs-lg, 1.2rem)' }}>עוד אין לך ליגה</h2>
        <p style={{ margin: 0, color: 'var(--text-3, #5f6670)', fontSize: 'var(--fs-sm)' }}>קיבלת קוד או קישור מחבר? אפשר להצטרף כאן</p>
        <button type="button" onClick={() => setLeagueSheet('join')} style={{ marginTop: '1rem', padding: '0.8rem 1.4rem', borderRadius: 14, border: 'none', fontWeight: 800, color: '#fff', background: 'linear-gradient(135deg, var(--theme-primary, #a50044), var(--theme-secondary, #004d98))', cursor: 'pointer', fontFamily: 'inherit' }}>🔗 הצטרפות לליגה</button>
        {leagueInfo.canCreate && <button type="button" onClick={() => setLeagueSheet('create')} style={{ marginTop: '0.5rem', padding: '0.7rem 1.2rem', borderRadius: 14, border: '1.5px solid var(--border, #e5e7eb)', fontWeight: 700, background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', cursor: 'pointer', fontFamily: 'inherit' }}>➕ פתיחת ליגה חדשה</button>}
        <SwitchAccountButton user={user} style={{ marginTop: '1rem', padding: '0.6rem 1.1rem', borderRadius: 14, border: '1.5px solid var(--border, #e5e7eb)', fontWeight: 700, background: 'var(--surface, #fff)', color: 'var(--text, #23272f)', cursor: 'pointer', fontFamily: 'inherit' }} />
        <button type="button" onClick={onLogout} style={{ marginTop: '1.2rem', border: 'none', background: 'none', color: 'var(--text-3, #5f6670)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}>יציאה</button>
        {leagueSheets}
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{
        padding: '1.5rem 6px',
        textAlign: 'center',
        minHeight: '50vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center'
      }}>
        {/* גולי מתגלגל בזמן הטעינה */}
        <div style={{ marginBottom: '0.6rem' }}><GoliSprite mood="loading" talk={false} size={72} /></div>
        <h2 style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-md)', fontWeight: '500', marginBottom: '1rem' }}>טוען נתונים...</h2>
        {/* שלד בצורת כרטיסי המשחק, כדי שהמסך לא יקפוץ כשהם מגיעים */}
        <div style={{ width: '100%', maxWidth: 560, textAlign: 'initial' }}>
          <SkeletonBetCards cards={3} ball={false} />
        </div>
      </div>
    );
  }

  return (
    // clip ולא hidden: חותך גלישה לרוחב (אנימציית לשונית) בלי להפוך את
    // העטיפה למכל גלילה, כך ש-sticky בפנים ממשיך לעבוד
    <div style={{ overflowX: 'clip' }}>
      {/* דשא (מצב יום) וזרקורים על כל המסך */}
      <StadiumBackdrop />
      {leagueSheets}
      <PlayerHeader
        league={currentLeague}
        showLeague={!!leagueInfo && (leagueInfo.leagues.length > 1 || leagueInfo.canCreate)}
        onOpenLeagues={() => setLeagueSheet('switch')}
        user={user}
        selectedWeek={selectedWeek}
        onLogout={onLogout}
        onOpenSettings={toggleSettings}
        settingsOpen={activeTab === 'settings'}
      />

      <GoliPullRefresh contentRef={contentRef} onRefresh={pullRefresh} enabled={!tourOpen} />
      <div className="container" ref={contentRef}>
        <div
          {...swipe}
          /* אין כאן touchAction בכוונה. ההחלקה נמדדת מהתחלה לסוף בלבד
             ולא קוראת ל-preventDefault, ולכן אין מה להגביל - ו-pan-y היה
             דווקא מכבה גלילה לרוחב בטבלאות הרחבות שבפנים. */
        >
          {tabPane('betting', (
            <>
            <PayStrip leagueId={leagueInfo?.current || null} />
            <BettingInterface
              selectedWeek={selectedWeek}
              matches={matches}
              bets={bets}
              user={user}
              onBetUpdate={handleBetUpdate}
              onBetSaved={handleBetSaved}
              hasStarted={hasStarted}
              startedSlot={(
                <AllBetsViewer weeks={weeks} user={user} active={activeTab === 'betting'} embedded currentWeek={selectedWeek} onHasStarted={setHasStarted} />
              )}
              onBetsImported={() => selectedWeek && loadWeekData(selectedWeek._id)}
              active={activeTab === 'betting'}
            />
            </>
          ))}

          {tabPane('leaderboard', (
            <Leaderboard leaderboard={leaderboard} user={user} active={activeTab === 'leaderboard'} />
          ))}

          {tabPane('stats', (
            <>
              <WrappedCard user={user} weeks={weeks} />
              <PlayerStats user={user} active={activeTab === 'stats'} />
            </>
          ))}

          {/* ההגדרות נבנות מחדש בכל פתיחה, כדי שטופס לא יישאר עם ערכים ישנים */}
          {activeTab === 'settings' && tabPane('settings', (
            <SettingsView
              user={user}
              onThemeChange={onThemeChange}
              onProfileChange={onProfileChange}
            />
          ))}

          {currentLeague?.role === 'manager' && tabPane('manage', (
            <ManageView active={activeTab === 'manage'} league={currentLeague} onLeagueChanged={(x) => setLeagueInfo((info) => info && ({
              ...info, leagues: info.leagues.map((l) => (String(l._id) === String(x._id) ? { ...l, ...x, role: l.role } : l))
            }))} />
          ))}
        </div>
      </div>

      <BottomNav tabs={tabs} activeTab={activeTab} onSelect={goTab} />

      <GoliPop />
      {/* 🤖 רובוגול - רק למנהל של הליגה הנוכחית, על הליגה הזו בלבד, ורק
          בלשונית הניהול (לא מעל כרטיסי ההימורים). השיחה נשמרת במעבר לשוניות */}
      {currentLeague?.role === 'manager' && activeTab === 'manage' && <GoliAgent key={String(currentLeague._id)} scope={`manager:${currentLeague._id}`} />}
      <GoliWeeklySummary
        weeks={weeks}
        user={user}
        blocked={tourOpen || !userId || !tourSeen(userId)}
        onOpenTable={() => goTab('leaderboard')}
      />
      {/* סיכום החודש שעבר - פעם אחת בתחילת החודש */}
      <WrappedAuto weeks={weeks} user={user} blocked={tourOpen || !userId || !tourSeen(userId)} />
      {/* בחג: גולי מחופש קופץ עם ברכה, פעם אחת בחג */}
      <HolidayGreeting blocked={tourOpen || !userId || !tourSeen(userId)} />

      {tourOpen && (
        <Walkthrough
          steps={rulesTour && weekRules ? buildRulesSteps(weekRules) : whatsNew ? buildWhatsNewSteps({ week: selectedWeek }) : buildTourSteps({ week: selectedWeek, hasMatches: matches.length > 0, user, onProfileChange, rules: weekRules })}
          onTab={(key) => { if (key !== activeTab) goTab(key); }}
          onClose={closeTour}
        />
      )}
    </div>
  );
}

export default PlayerView;
