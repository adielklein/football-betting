import React, { useState, useEffect, useRef } from 'react';
import { nextSingleDigit } from '../../services/scoreInput';
import TeamLogo from '../TeamLogo';
import TeamShirt, { resultState } from '../TeamShirt';
import { shirtsForMatch } from '../../data/kits';
import LeagueLogo from '../LeagueLogo';
import TvChannels from '../TvChannels';
import MatchInsightsModal from './MatchInsightsModal';
import LiveScore from './LiveScore';
import GoalFlash from './GoalFlash';
import useLiveScores from '../../services/useLiveScores';
import { showsLiveBadge } from '../../services/liveBetStatus';
import { setUnsavedChecker } from '../../services/unsavedGuard';
import { toast } from '../../services/toast';
import { pop, confettiFrom, once } from '../../services/motion';
import { hapticError } from '../../services/haptics';
import { formatCountdown, formatLockMoment } from '../../services/countdown';
import Score from '../Score';
import { textOn } from '../../services/readableColor';
import { API_URL as API_BASE } from '../../config';
import { CountdownRing, GoalNetShot, LockSnap, ScoreboardClock } from '../Motifs';
import { lockModeOf, isMatchLocked, nextLockAt, byKickoff } from '../../services/betLock';
import GoliSprite from '../GoliSprite';
import BetSection, { useSectionOpen } from './BetSection';
import CalendarSheet from './CalendarSheet';
import GoliHome, { SleepyGoli } from './GoliHome';
import ImportBetsBanner from './ImportBetsBanner';
import { goliPop } from '../../services/goliPop';
import ExtraTimeBet from './ExtraTimeBet';
import { etOffered } from '../../services/extraTime';
import { RulesStrip, BoostPill, BOOST, useWeekRules } from './Boost';

// קבוצה לחיצה - פותחת את חלון הנתונים. חולצה ומתחתיה השם, באותם גדלים
// ומרווחים כמו ב"כל ההימורים", כדי ששני המסכים ייראו אותו דבר.
function TeamPicker({ name, logo, shirt, state, jumpAt }) {
  // לחיצה רק מהפכת את החולצה. חלון הנתונים נפתח מכפתור "נתונים" בלבד -
  // כשגם החולצה פתחה אותו, נגיעה מקרית בה הקפיצה חלון באמצע הימור
  const [flipAt, setFlipAt] = useState(0);
  const handleClick = () => setFlipAt(Date.now());
  return (
    <button
      type="button"
      onClick={handleClick}
      style={{
        flex: '1 1 0',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
        textAlign: 'center',
        fontWeight: '700',
        fontSize: 'var(--fs-sm)',
        lineHeight: '1.2',
        minWidth: 0,
        color: 'var(--text, #333)',
        background: 'transparent',
        border: 'none',
        padding: '4px 2px',
        borderRadius: '10px',
        cursor: 'pointer',
        font: 'inherit',
        WebkitTapHighlightColor: 'transparent',
        touchAction: 'manipulation',
        transition: 'background 0.2s ease'
      }}
      onTouchStart={(e) => { e.currentTarget.style.background = 'var(--surface-3, #f2f6fc)'; }}
      onTouchEnd={(e) => { e.currentTarget.style.background = 'transparent'; }}
      onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface-3, #f2f6fc)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
      aria-label={name}
    >
      {/* הסימון יושב ליד השם ולא על הלוגו. כשהוא היה מוצמד לפינת הלוגו הוא
          כיסה חלק ממנו, והסמל של הקבוצה הוא בדיוק מה שמזהים לפיו בסריקה
          מהירה של שלושה-עשר משחקים. */}
      {/* הסמל שנשמר בייבוא מ-365 הוא של הקבוצה הנכונה. בלעדיו הרכיב
          מנחש לפי השם מול מקור אחר, וזה מה שהיה כאן עד עכשיו */}
      {shirt ? (
        <TeamShirt kit={shirt.kit} color={shirt.color} size={42} shine state={state} jumpAt={jumpAt} flipAt={flipAt}><TeamLogo name={name} src={logo} size={9} /></TeamShirt>
      ) : (
        <TeamLogo name={name} src={logo} />
      )}
      {/* עד שתי שורות, ורק אז שלוש נקודות. בשורה אחת "מנצ'סטר סיטי" נחתך
          ל"מנצ'סטר ..." - ובדיוק המילה השנייה מבדילה בין שתי הקבוצות */}
      <span style={{
        fontWeight: 700, maxWidth: '100%',
        display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2,
        overflow: 'hidden', overflowWrap: 'anywhere'
      }}>
        {name}
      </span>
    </button>
  );
}

// השרת מסביר בדיוק למה שמירה נדחתה, והלקוח היה זורק את ההסבר ומציג
// "שגיאה בשמירת ההימור" גנרי. שחקן שניסה להמר אחרי שההימורים נסגרו
// ראה שגיאה בלי לדעת למה, וחשב שהאפליקציה פשוט לא שמרה לו.
const SAVE_ERRORS = [
  // נעילה לפי משחק: רק המשחק הזה נסגר, שאר הטופס נשאר פתוח
  { match: /already started/i, text: 'המשחק כבר התחיל - ההימור עליו נסגר', closed: false, matchClosed: true },
  { match: /locked/i, text: 'ההימורים לשבוע הזה כבר נסגרו', closed: true },
  { match: /expired/i, text: 'זמן ההימורים הסתיים', closed: true },
  { match: /not active/i, text: 'השבוע הזה אינו פתוח להימורים', closed: true }
];

const describeSaveError = (serverMessage) => {
  const hit = SAVE_ERRORS.find((e) => e.match.test(serverMessage || ''));
  return hit || { text: 'שגיאה בשמירת ההימור', closed: false };
};
// כמה זמן אחרי ההקשה האחרונה ההימור נשמר. מספיק כדי להקליד תוצאה
// דו-ספרתית ולעבור לשדה השני בלי שמירת ביניים, וקצר מספיק כדי שיישמר
// לפני שסוגרים את האפליקציה.
const AUTOSAVE_DELAY = 900;

function BettingInterface({ selectedWeek, matches, bets, user, onBetUpdate, onBetSaved, onBetsImported, active = true, startedSlot = null, hasStarted = false }) {
  const [openSection, toggleOpenSection] = useSectionOpen('open');
  const [insightsFor, setInsightsFor] = useState(null);
  const [localBets, setLocalBets] = useState({});
  // מצב שמירה לכל משחק: 'saving' בזמן שליחה, 'error' אחרי כישלון
  const [saveStatus, setSaveStatus] = useState({});
  const timersRef = useRef({});
  const [savedAnimation, setSavedAnimation] = useState(null);
  const [timeLeft, setTimeLeft] = useState(null);
  // השרת דחה שמירה בגלל סגירה. הדגל מקומי בכוונה - הוא מסנכרן את המסך
  // עם המציאות מיד, בלי להמתין לטעינה מחדש של השבוע.
  const [lockedByServer, setLockedByServer] = useState(false);
  // משחקים שהשרת אמר שכבר התחילו (נעילה לפי משחק) - גם אם השעון של הטלפון מפגר
  const [closedByServer, setClosedByServer] = useState({});
  const perMatch = lockModeOf(selectedWeek) === 'match';
  // משחק סגור להימורים: התחיל (לפי שעת הפתיחה שלו), או שהשרת אמר שהוא סגור
  const matchClosed = (match) =>
    Boolean(closedByServer[match._id]) || (perMatch && isMatchLocked(selectedWeek, match, matches));
  // בלשונית ההימורים רק משחקים שעוד אפשר להמר עליהם. משחק שהתחיל עובר
  // ל"כל ההימורים" (שם רואים את כולם, את מצבו החי ואת התגובות)
  const openMatches = byKickoff(matches).filter((m) => !matchClosed(m));
  // לאן סופרים לאחור: המשחק הבא שנסגר, או נעילת השבוע בשיטה הישנה
  const lockTarget = perMatch ? nextLockAt(selectedWeek, matches) : (selectedWeek?.lockTime ? new Date(selectedWeek.lockTime).getTime() : null);

  const { liveByMatchId, goalAtByMatchId, goalByMatchId } = useLiveScores(selectedWeek?._id, active);

  const [calendarOpen, setCalendarOpen] = useState(false);

  const API_URL = API_BASE;

  // כללי ליגה מיוחדים שבתוקף בשבוע (בוסט, בול במשחק שערים), ומשחק הבוסט שלי
  const rules = useWeekRules(selectedWeek?._id);
  const [boostId, setBoostId] = useState(null);
  const [boostBusy, setBoostBusy] = useState(false);
  useEffect(() => {
    setBoostId(null);
    if (!selectedWeek?._id || !rules?.boost) return undefined;
    let off = false;
    fetch(`${API_URL}/bets/boost/${selectedWeek._id}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off) setBoostId(d?.matchId || null); }).catch(() => {});
    return () => { off = true; };
  }, [selectedWeek?._id, !!rules?.boost]); // eslint-disable-line react-hooks/exhaustive-deps
  const boostMatch = boostId ? matches.find((m) => m._id === boostId) : null;
  const boostLocked = !!(boostMatch && matchClosed(boostMatch));
  const chooseBoost = async (match) => {
    const next = boostId === match._id ? null : match._id;
    setBoostBusy(true);
    try {
      const r = await fetch(`${API_URL}/bets/boost`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ weekId: selectedWeek._id, matchId: next }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d.message || 'הבוסט לא נשמר'); return; }
      setBoostId(next);
      toast.success(next ? `🚀 הבוסט על ${match.team1} - ${match.team2}${bets[match._id]?.team1Goals === undefined ? ' - עכשיו רק להמר עליו' : ''}` : 'הבוסט בוטל');
    } catch (e) { toast.error('הבוסט לא נשמר - בדקו את החיבור'); } finally { setBoostBusy(false); }
  };

  // Live countdown timer
  useEffect(() => {
    if (!lockTarget) { setTimeLeft(null); return; }
    const calcTimeLeft = () => {
      const diff = lockTarget - Date.now();
      if (diff <= 0) return null;
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      return { days, hours, minutes, seconds, total: diff };
    };
    setTimeLeft(calcTimeLeft());
    const timer = setInterval(() => {
      const tl = calcTimeLeft();
      setTimeLeft(tl);
      if (!tl) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [lockTarget]);

  // הנעילה של המשחק הבא: כשהספירה מגיעה לאפס המסך מצויר מחדש, והמשחק
  // שהתחיל ננעל מיד (גם כשהספירה לאחור לא מוצגת)
  const [, setLockTick] = useState(0);
  useEffect(() => {
    if (!lockTarget) return undefined;
    const wait = lockTarget - Date.now();
    if (wait <= 0 || wait > 2 ** 31 - 1) return undefined;
    const t = setTimeout(() => setLockTick((x) => x + 1), wait + 50);
    return () => clearTimeout(t);
  }, [lockTarget]);

  useEffect(() => { setLockedByServer(false); setClosedByServer({}); }, [selectedWeek?._id]);

  // ההימורים מהשרת נכנסים לטופס רק במשחקים שהמשתמש לא נוגע בהם כרגע.
  // עם שמירה אוטומטית ההימורים מתעדכנים תוך כדי הקלדה, והחלפה מלאה של
  // הטופס הייתה מוחקת ספרה שהוקלדה הרגע במשחק אחר.
  const prevBetsRef = useRef({});
  useEffect(() => {
    const prevServer = prevBetsRef.current;
    setLocalBets((prev) => {
      const next = { ...prev };
      Object.keys(bets).forEach((matchId) => {
        const b = bets[matchId];
        if (b.team1Goals === undefined || b.team2Goals === undefined) return;
        const local = prev[matchId];
        const old = prevServer[matchId];
        const dirty = local && (old
          ? local.team1Goals !== String(old.team1Goals) || local.team2Goals !== String(old.team2Goals)
          : (local.team1Goals || '') !== '' || (local.team2Goals || '') !== '');
        if (!dirty) next[matchId] = { team1Goals: String(b.team1Goals), team2Goals: String(b.team2Goals) };
      });
      return next;
    });
    prevBetsRef.current = bets;
  }, [bets]);

  // הקלט מוגבל לספרה אחת. עם inputMode מספרי הדפדפן פותח
  // מקלדת ספרות במקום מקלדת מלאה, וזה חוסך את רוב החיכוך במילוי שלושה-עשר
  // משחקים - בלי לקחת מקום מהפריסה, שאין בה מקום לתת.
  const handleBetChange = (matchId, field, value) => {
    const digits = String(value).replace(/\D/g, '').slice(0, 1);

    setLocalBets(prev => ({
      ...prev,
      [matchId]: {
        ...prev[matchId],
        [field]: digits
      }
    }));
    // שינוי אחרי כישלון הוא ניסיון חדש
    setSaveStatus((prev) => (prev[matchId] === 'error' ? { ...prev, [matchId]: undefined } : prev));
    if (digits) pop(document.getElementById(`bet-${matchId}-${field === 'team1Goals' ? 1 : 2}`));
  };

  // ספרה בקובייה מעבירה מיד לקובייה השנייה, לשני הכיוונים, כל עוד השנייה
  // ריקה. כשהיא כבר מלאה הסמן נשאר, וכל ספרה נוספת מחליפה את מה שיש בקובייה. ראה nextSingleDigit ב-services/scoreInput.js.
  // המעבר קורה בתוך אירוע ההקלדה, כדי שהמקלדת באייפון תישאר פתוחה
  const handleScoreInput = (e, matchId, field) => {
    const el = e.target;
    const { value, typed } = nextSingleDigit({ prev: localBets[matchId]?.[field], raw: el.value, caret: el.selectionStart });
    handleBetChange(matchId, field, value);
    const [other, n] = field === 'team1Goals' ? ['team2Goals', 2] : ['team1Goals', 1];
    if (typed && (localBets[matchId]?.[other] ?? '') === '') document.getElementById(`bet-${matchId}-${n}`)?.focus({ preventScroll: true });
  };

  // שמירה של משחק אחד. נקראת אוטומטית אחרי הקלדה, ומכפתור "נסה שוב".
  // keepalive מאפשר לבקשה להסתיים גם כשהדף נסגר באמצע.
  const saveBet = async (matchId, bet, { keepalive = false } = {}) => {
    setSaveStatus((prev) => ({ ...prev, [matchId]: 'saving' }));
    const prediction = {
      team1Goals: parseInt(bet.team1Goals, 10) || 0,
      team2Goals: parseInt(bet.team2Goals, 10) || 0
    };

    try {
      const response = await fetch(`${API_URL}/bets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive,
        body: JSON.stringify({
          userId: user.id,
          matchId: matchId,
          weekId: selectedWeek._id,
          ...prediction
        })
      });

      if (response.ok) {
        setSaveStatus((prev) => ({ ...prev, [matchId]: undefined }));
        setSavedAnimation(matchId);
        setTimeout(() => setSavedAnimation((cur) => (cur === matchId ? null : cur)), 1500);
        if (onBetSaved) onBetSaved(matchId, prediction);
        else await onBetUpdate();
      } else {
        const body = await response.json().catch(() => null);
        const reason = describeSaveError(body?.message);
        setSaveStatus((prev) => ({ ...prev, [matchId]: 'error' }));
        hapticError();
        toast.error(reason.text);

        // נסגר בזמן שהמסך היה פתוח: אין טעם להשאיר טופס חי שכל שמירה בו
        // תיכשל. המסך עובר מיד למצב סגור, כמו במסך שנטען מחדש.
        if (reason.closed) setLockedByServer(true);
        if (reason.matchClosed) setClosedByServer((prev) => ({ ...prev, [matchId]: true }));
      }
    } catch (error) {
      console.error('Error saving bet:', error);
      setSaveStatus((prev) => ({ ...prev, [matchId]: 'error' }));
      hapticError();
      toast.error('ההימור לא נשמר - בדקו את החיבור ונסו שוב');
    }
  };

  const getLeagueColor = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.color) {
      return match.leagueId.color;
    }
    const colors = {
      'english': '#dc3545',
      'spanish': '#007bff',
      'world': '#6f42c1'
    };
    return colors[match.league] || '#6c757d';
  };

  const getLeagueName = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.name) {
      return match.leagueId.name;
    }
    const names = {
      'english': 'פרמייר ליג',
      'spanish': 'לה ליגה',
      'world': 'ליגת העל'
    };
    return names[match.league] || match.league;
  };

  const isLocked = () => {
    if (lockedByServer) return true;
    if (selectedWeek?.locked) return true;
    if (selectedWeek?.lockTime) {
      const lockTime = new Date(selectedWeek.lockTime);
      const now = new Date();
      return now >= lockTime;
    }
    return false;
  };

  const isBetChanged = (matchId) => {
    const current = localBets[matchId];
    const existing = bets[matchId];

    if (!current) return false;
    if (!existing) return current.team1Goals !== '' || current.team2Goals !== '';

    return current.team1Goals !== existing.team1Goals?.toString() ||
           current.team2Goals !== existing.team2Goals?.toString();
  };

  const isBetComplete = (matchId) => {
    const bet = localBets[matchId];
    // שדה שלא נגעו בו הוא undefined ולא מחרוזת ריקה - שניהם "לא מולא".
    // בלי זה הימור עם צד אחד נשמר כאילו בצד השני הוקלד 0.
    const filled = (v) => v !== undefined && v !== null && v !== '';
    return !!bet && filled(bet.team1Goals) && filled(bet.team2Goals);
  };

  // משחקים שההימור בהם שלם, שונה מהשמור, ולא נמצא כרגע בשליחה או בכישלון
  const pendingIds = () => matches
    .map((m) => m._id)
    .filter((id) => isBetChanged(id) && isBetComplete(id) && !saveStatus[id])
    .filter((id) => { const m = matches.find((x) => x._id === id); return !m || !matchClosed(m); });

  // שמירה אוטומטית: כל הקלדה מאפסת את הטיימר של המשחק שלה
  useEffect(() => {
    if (isLocked()) return undefined;
    const timers = timersRef.current;
    Object.values(timers).forEach(clearTimeout);
    timersRef.current = {};
    pendingIds().forEach((id) => {
      const bet = localBets[id];
      timersRef.current[id] = setTimeout(() => saveBet(id, bet), AUTOSAVE_DELAY);
    });
    return () => Object.values(timersRef.current).forEach(clearTimeout);
  }, [localBets, bets, saveStatus, matches, lockedByServer, selectedWeek?._id]);

  // יציאה מהמסך, מעבר לאפליקציה אחרת או סגירה לפני שהטיימר הספיק:
  // שומרים מיד את מה שממתין, במקום לאבד אותו
  const flushRef = useRef(() => {});
  flushRef.current = () => {
    if (isLocked()) return;
    pendingIds().forEach((id) => {
      clearTimeout(timersRef.current[id]);
      saveBet(id, localBets[id], { keepalive: true });
    });
  };
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushRef.current(); };
    const onPageHide = () => flushRef.current();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      flushRef.current();
    };
  }, []);

  // מה שהשמירה האוטומטית לא יכולה להציל: הימור שמולא רק בצד אחד, או
  // שמירה שנכשלה. רק עליהם שואלים לפני יציאה.
  useEffect(
    () => setUnsavedChecker(() => matches.some((m) =>
      isBetChanged(m._id) && (!isBetComplete(m._id) || saveStatus[m._id] === 'error'))),
    [matches, localBets, bets, saveStatus]
  );

  // "כל ההימורים הוזנו": חגיגה קטנה ברגע שההימור האחרון נשמר. פעם אחת לשבוע
  // לכל מכשיר, ורק כשזה קורה מול העיניים - לא בכל כניסה למסך מלא
  const counterRef = useRef(null);
  const panelRef = useRef(null);
  const prevCount = useRef(null);
  const prevWeekId = useRef(null);
  const [celebrateDone, setCelebrateDone] = useState(false);
  // מחממים את הבמה התלת-ממדית כשעוד יש הימורים למלא, כדי שהשער בחגיגה
  // יופיע בתלת-ממד מיד ולא יחכה לטעינת הספרייה
  useEffect(() => {
    const t = setTimeout(() => { import('../../three/stage').then((m) => m.getStage()); }, 2500);
    return () => clearTimeout(t);
  }, []);
  const doneNow = matches.length > 0 &&
    Object.keys(bets).filter((id) => bets[id].team1Goals !== undefined).length >= matches.length;
  useEffect(() => {
    const count = Object.keys(bets).filter((id) => bets[id].team1Goals !== undefined).length;
    // מעבר לשבוע אחר הוא לא "סיים עכשיו" - מתחילים לספור מחדש
    if (prevWeekId.current !== selectedWeek?._id) {
      prevWeekId.current = selectedWeek?._id;
      prevCount.current = count;
      return undefined;
    }
    const before = prevCount.current;
    prevCount.current = count;
    if (before === null || !doneNow || before >= matches.length) return undefined;
    if (!once(`all-bets:${selectedWeek?._id}`)) return undefined;
    // ההימור האחרון נשמר בדרך כלל כשהמסך גלול למטה - קופצים לראש המסך
    // כדי שרואים את השער והקונפטי. סוגרים את המקלדת, ואם צריך לגלול -
    // מחכים שהגלילה תסתיים לפני החגיגה
    const panel = panelRef.current;
    const top = panel ? panel.getBoundingClientRect().top : 0;
    const needScroll = panel && (top < 0 || top > window.innerHeight * 0.4);
    if (needScroll) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      window.scrollTo({ top: Math.max(0, window.scrollY + top - 12), behavior: 'smooth' });
    }
    let hide;
    const start = setTimeout(() => {
      setCelebrateDone(true);
      confettiFrom(counterRef.current, { count: 70 });
      goliPop({ mood: 'celebrate', text: 'כל ההימורים בפנים! עכשיו רק לחכות לשריקה ⚽' });
      hide = setTimeout(() => setCelebrateDone(false), 4000);
    }, needScroll ? 550 : 0);
    return () => { clearTimeout(start); clearTimeout(hide); };
  }, [bets, matches.length, doneNow, selectedWeek?._id]);

  // אין שבוע פתוח להימורים. אם יש משחקים חיים או שהסתיימו (של השבוע
  // האחרון) - הם המסך, בלי כרטיס "ממתינים" מעליהם
  if (!selectedWeek?.active) {
    // הסלוט תמיד באותו מקום בעץ, אחרת הוא נבנה מחדש בכל החלפה
    return (
      <>
      {!hasStarted && <div className="card" style={{
        textAlign: 'center',
        padding: '2.5rem 1rem',
        background: 'var(--info-bg, #f8f9ff)'
      }}>
        {/* גולי ישן עד שהשבוע הבא נפתח */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.2rem' }}><SleepyGoli size={92} /></div>
        <h2 style={{ fontSize: 'var(--fs-md)', color: 'var(--text-2, #444)', marginBottom: '0.3rem' }}>ממתינים לשבוע החדש</h2>
        <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)' }}>השבוע עדיין לא הופעל על ידי המנהל</p>
      </div>}
      {startedSlot}
      </>
    );
  }

  if (isLocked() || (matches.length > 0 && openMatches.length === 0)) {
    return (
      <>
      {!hasStarted && <div className="card" style={{
        textAlign: 'center',
        padding: '2.5rem 1rem',
        background: 'var(--warn-bg, #fff8f0)'
      }}>
        <div style={{ marginBottom: '0.75rem' }}><LockSnap /></div>
        <h2 style={{ fontSize: 'var(--fs-md)', color: 'var(--text-2, #444)', marginBottom: '0.3rem' }}>ההימורים נסגרו</h2>
        <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)' }}>
          {perMatch
            ? <>כל המשחקים של {selectedWeek.name} כבר התחילו, וההימורים עליהם נסגרו.</>
            : <>ההימורים ל{selectedWeek.name} נסגרו עם תחילת המשחק הראשון
              {selectedWeek.lockTime ? ` (${new Date(selectedWeek.lockTime).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })})` : ''}.</>}
        </p>
      </div>}
      {startedSlot}
      </>
    );
  }

  const savedCount = openMatches.filter((m) => bets[m._id] && bets[m._id].team1Goals !== undefined).length;
  const progressPercent = openMatches.length > 0 ? (savedCount / openMatches.length) * 100 : 0;

  return (
    <div>
      {/* כותרת + פרוגרס. על משטח משלה: במצב יום הרקע הוא דשא, וטקסט ישר עליו לא נקרא */}
      <div ref={panelRef} data-tour="week-panel" className="pitch-panel" style={{
        marginBottom: '0.6rem'
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.4rem'
        }}>
          <h2 style={{ margin: 0, fontSize: 'var(--fs-md)', fontWeight: '700', color: 'var(--text, #333)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flex: '1 1 auto' }}>{selectedWeek.name}</h2>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
          {/* הוספת משחקי השבוע ליומן של הטלפון */}
          {matches.some((m) => new Date(m.fullDate).getTime() > Date.now()) && (
            // אייקון בלבד: המקום בשורה שייך לבועה של גולי
            <button type="button" onClick={() => setCalendarOpen(true)} aria-label="הוסף את המשחקים ליומן" title="הוספה ליומן" style={{
              border: 'none', background: 'var(--surface-3, #eef0f3)', color: 'var(--text-2, #3d434c)', borderRadius: '12px',
              padding: '3px 8px', fontSize: 'var(--fs-sm)', lineHeight: 1.3, cursor: 'pointer', fontFamily: 'inherit'
            }}>📅</button>
          )}
          <span ref={counterRef} style={{
            fontSize: 'var(--fs-xs)',
            color: savedCount === openMatches.length ? '#fff' : 'var(--good-fg, #28a745)',
            backgroundColor: savedCount === openMatches.length ? '#1a6b35' : 'var(--good-bg, #e8f5e9)',
            padding: '3px 10px',
            borderRadius: '12px',
            fontWeight: '700',
            transition: 'all 0.3s ease'
          }}>
            {savedCount}/{openMatches.length}
          </span>
          </span>
        </div>
        {/* הבית הקבוע של גולי, בשורה משלו מתחת לשם השבוע: אומר כמה נשאר, מגיב
            לליטוף ותופס את המטבע מהכותרת. בשורה של השם, עם שם ארוך ("ליגת
            האלופות מחזור 6"), הבועה נחתכה ל"יאללה, מתחי..." */}
        <div style={{ display: 'flex', justifyContent: 'flex-start', margin: '0.15rem 0 0.35rem' }}>
          <GoliHome saved={savedCount} total={openMatches.length} urgent={!!timeLeft && timeLeft.total < 3600000} />
        </div>
        {/* Progress bar */}
        <div style={{
          height: '3px',
          backgroundColor: 'var(--surface-3, #e8e8e8)',
          borderRadius: '2px',
          overflow: 'hidden'
        }}>
          <div style={{
            height: '100%',
            width: `${progressPercent}%`,
            background: progressPercent === 100
              ? 'linear-gradient(90deg, #28a745, #20c997)'
              : 'linear-gradient(90deg, #007bff, #0dcaf0)',
            borderRadius: '2px',
            transition: 'width 0.5s cubic-bezier(0.4, 0, 0.2, 1)'
          }}></div>
        </div>

        {celebrateDone ? (
          <div role="status" style={{
            fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--good-fg, #1a6b35)', background: 'var(--good-bg, #e8f5e9)',
            borderRadius: '10px', padding: '4px 8px', marginTop: '0.4rem', textAlign: 'center', animation: 'doneIn .45s ease-out both'
          }}>
            כל ההימורים הוזנו ✓
            <GoalNetShot />
          </div>
        ) : (
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #5f6670)', marginTop: '0.3rem', textAlign: 'center' }}>
            ההימורים נשמרים אוטומטית
          </div>
        )}

        {/* ספירה לאחור: משפט כשנשאר יותר מיום, שעון ביום האחרון, ומתחת -
            מתי בדיוק ההימורים נסגרים. קודם היו שתי תיבות ("יום אחד" ו-
            "17:22:22") שלא היה ברור שהן זמן אחד */}
        {timeLeft && (() => {
          const urgent = timeLeft.total < 3600000;
          const today = timeLeft.total < 86400000;
          // עשר הדקות האחרונות: כל הכרטיס אדום ופועם, ומי שעוד לא הימר רואה את זה
          const final = timeLeft.total < 600000;
          const fg = final ? '#fff' : urgent ? 'var(--bad-fg, #a81f17)' : today ? 'var(--warn-fg, #7c5306)' : 'var(--info-fg, #1560ad)';
          const cd = formatCountdown(timeLeft);
          return (
            <div role="timer" aria-live="off" data-tour="countdown" className={final ? 'cd-final' : undefined} style={{
              marginTop: '0.5rem', padding: '0.5rem 0.7rem', borderRadius: '12px', textAlign: 'center',
              background: final ? 'linear-gradient(135deg, #b91c1c, #7f1d1d)' : urgent ? 'var(--bad-bg, #fef2f2)' : today ? 'var(--warn-bg, #fffbeb)' : 'var(--info-bg, #eff6ff)',
              border: `1px solid ${final ? '#7f1d1d' : urgent ? '#fca5a5' : today ? '#fde68a' : '#bfdbfe'}`
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', color: fg }}>
                {/* בשעה האחרונה: טבעת שמתרוקנת, מכתום לאדום */}
                {urgent
                  ? <CountdownRing fraction={timeLeft.total / 3600000} />
                  : <span aria-hidden="true" style={{ fontSize: 'var(--fs-sm)' }}>{today ? '⏳' : '⏰'}</span>}
                <span style={{ fontSize: 'var(--fs-sm)', fontWeight: final ? 800 : 600 }}>{final ? 'פחות מ-10 דקות!' : perMatch ? 'המשחק הבא נסגר בעוד' : 'נסגר בעוד'}</span>
                {/* ביום האחרון: לוח תוצאות שהספרות בו מתהפכות. מעל יום - משפט */}
                {cd.clock
                  ? <ScoreboardClock text={cd.text} urgent={urgent} />
                  : <span style={{ fontSize: 'var(--fs-md)', fontWeight: 800 }}>{cd.text}</span>}
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: final ? 'rgba(255,255,255,0.85)' : 'var(--text-3, #5f6670)', marginTop: '2px' }}>
                {final && !perMatch ? 'מי שלא הימר - עכשיו · ' : ''}{formatLockMoment(lockTarget)}
              </div>
              {perMatch && (
                <div style={{ fontSize: 'var(--fs-xs)', color: final ? "rgba(255,255,255,0.85)" : "var(--text-3, #5f6670)", marginTop: '2px' }}>
                  כל משחק נסגר כשהוא מתחיל
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* אותם משחקים כבר הומרו בליגה פרטית אחרת - אפשר להעתיק */}
      <ImportBetsBanner weekId={selectedWeek?._id} onImported={onBetsImported} />

      <RulesStrip rules={rules} boostMatch={boostMatch} boostLocked={boostLocked} />

      <BetSection id="open" icon="✍️" title="פתוחים להימור" count={openMatches.length} open={openSection} onToggle={toggleOpenSection}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {openMatches.map((match, index) => {
          const currentBet = localBets[match._id] || {};
          const existingBet = bets[match._id] || {};
          const hasResult = match.result?.team1Goals !== undefined;
          const hasChanges = isBetChanged(match._id);
          const isComplete = isBetComplete(match._id);
          const isSaving = saveStatus[match._id] === 'saving';
          const saveFailed = saveStatus[match._id] === 'error';
          const isSaved = existingBet.team1Goals !== undefined;
          const justSaved = savedAnimation === match._id;
          const live = liveByMatchId[match._id];
          const closed = matchClosed(match);
          const boosted = rules?.boost && boostId === match._id;

          return (
            <div key={match._id} data-tour={index === 0 ? 'match-card' : undefined} style={{
              position: 'relative',
              padding: '0.7rem',
              border: '2px solid',
              borderColor: boosted ? BOOST : justSaved ? '#20c997' : (isSaved ? 'var(--border-2, #c3e6cb)' : 'var(--border, #eee)'),
              borderRadius: '14px',
              backgroundColor: closed ? 'var(--surface-3, #f4f5f7)' : (isSaved ? 'var(--surface-2, #fbfefb)' : 'var(--surface, #fff)'),
              transition: 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
              boxShadow: justSaved
                ? '0 0 0 3px rgba(40,167,69,0.15), 0 4px 12px rgba(40,167,69,0.1)'
                : (isSaved ? '0 2px 8px rgba(0,0,0,0.04)' : '0 1px 4px rgba(0,0,0,0.06)'),
              // נכנסים אחד אחרי השני, כמו השלד שהיה לפניהם
              animation: `slideUp 0.3s ease ${Math.min(index, 7) * 0.08}s both`
            }}>
              <GoalFlash at={goalAtByMatchId[match._id]} radius="14px" />
              {/* שורה עליונה: מספר + ליגה + תאריך */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.4rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{
                    fontSize: 'var(--fs-xs)',
                    color: 'var(--text-4, #bbb)',
                    fontWeight: '700',
                    minWidth: '18px'
                  }}>
                    #{index + 1}
                  </span>
                  <LeagueLogo league={match.leagueId} size={16} />
                  <span style={{
                    padding: '2px 8px',
                    backgroundColor: getLeagueColor(match),
                    color: textOn(getLeagueColor(match)),
                    borderRadius: '6px',
                    fontSize: 'var(--fs-xs)',
                    fontWeight: '700',
                    letterSpacing: '0.3px',
                    boxShadow: `0 2px 4px ${getLeagueColor(match)}33`
                  }}>
                    {getLeagueName(match)}
                  </span>
                  {rules?.boost && !closed && !boostLocked && (
                    <BoostPill on={boosted} multiplier={rules.boost.multiplier} busy={boostBusy} onClick={() => chooseBoost(match)} />
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                  {showsLiveBadge(live, match.result) ? (
                    <LiveScore live={live} prediction={existingBet} result={match.result} />
                  ) : (
                    <span style={{ color: 'var(--text-4, #aaa)', fontSize: 'var(--fs-xs)', fontWeight: '500' }}>
                      {match.date} • {match.time}
                    </span>
                  )}
                  <TvChannels match={match} />
                </div>
              </div>

              {/* יחסים */}
              {match.odds && (match.odds.homeWin || match.odds.draw || match.odds.awayWin) && (
                <div data-tour={index === 0 ? 'odds' : undefined} style={{
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '0.25rem',
                  marginBottom: '0.4rem'
                }}>
                  {[
                    { label: '1', value: match.odds.homeWin, bg: '#eef4ff', color: '#2b5bb8' },
                    { label: 'X', value: match.odds.draw, bg: '#fef6e6', color: '#8a5300' },
                    { label: '2', value: match.odds.awayWin, bg: '#edf7ee', color: '#1f6b2e' }
                  ].map(odd => (
                    <span key={odd.label} style={{
                      padding: '2px 10px',
                      backgroundColor: odd.bg,
                      borderRadius: '8px',
                      fontSize: 'var(--fs-xs)',
                      color: odd.color,
                      fontWeight: '700',
                      minWidth: '48px',
                      textAlign: 'center'
                    }}>
                      {odd.label}: {odd.value || '-'}
                    </span>
                  ))}
                </div>
              )}

              {/* שמות קבוצות + קלט ניקוד */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
                marginBottom: '0.4rem'
              }}>
                <TeamPicker
                  name={match.team1}
                  logo={match.team1LogoUrl}
                  shirt={shirtsForMatch(match).team1}
                  state={resultState(match, 1)}
                  jumpAt={goalByMatchId[match._id]?.side === 1 ? goalByMatchId[match._id].at : 0}
                />

                <div data-tour={index === 0 ? 'score-inputs' : undefined} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  flexShrink: 0
                }}>
                  <input
                    id={`bet-${match._id}-1`}
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={currentBet.team1Goals || ''}
                    disabled={closed}
                    aria-disabled={closed}
                    onChange={(e) => handleScoreInput(e, match._id, 'team1Goals')}
                    className="score-tile"
                    data-filled={currentBet.team1Goals !== '' && currentBet.team1Goals !== undefined ? '1' : '0'}
                    placeholder="?"
                  />
                  <span style={{
                    fontSize: 'var(--fs-lg)',
                    fontWeight: '800',
                    color: 'var(--text-4, #ccc)',
                    lineHeight: 1
                  }}>:</span>
                  <input
                    id={`bet-${match._id}-2`}
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={currentBet.team2Goals || ''}
                    disabled={closed}
                    aria-disabled={closed}
                    onChange={(e) => handleScoreInput(e, match._id, 'team2Goals')}
                    className="score-tile"
                    data-filled={currentBet.team2Goals !== '' && currentBet.team2Goals !== undefined ? '1' : '0'}
                    placeholder="?"
                  />
                </div>

                <TeamPicker
                  name={match.team2}
                  logo={match.team2LogoUrl}
                  shirt={shirtsForMatch(match).team2}
                  state={resultState(match, 2)}
                  jumpAt={goalByMatchId[match._id]?.side === 2 ? goalByMatchId[match._id].at : 0}
                />
              </div>

              {/* ⏳ הימור הארכה: רק כשהכלל דלוק, במשחק נוקאאוט עם הארכה, ואחרי שנשמר תיקו */}
              {!closed && !hasChanges && etOffered(rules, match, existingBet) && (
                <ExtraTimeBet match={match} bet={existingBet} points={rules.extraTime.points}
                  onSaved={(id, extraTime) => onBetSaved && onBetSaved(id, { extraTime: extraTime || undefined })} />
              )}

              {/* שורה תחתונה: כפתור הנתונים, ולידו מצב השמירה */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {/* הכפתור הבולט לחלון הנתונים. עד עכשיו החלון נפתח רק מלחיצה על
                  שם הקבוצה, עם אייקון קטן לידו - ורוב השחקנים לא גילו אותו */}
              <button
                type="button"
                className="stats-pill"
                data-tour={index === 0 ? 'stats-pill' : undefined}
                onClick={() => setInsightsFor({ match, focusTeam: 1 })}
                aria-label={`נתונים על ${match.team1} נגד ${match.team2}`}
              >
                <span aria-hidden="true">📊</span> נתונים
              </button>
              {/* מצב שמירה: שורה קטנה במקום כפתור. גובה קבוע כדי שהכרטיס לא יקפוץ */}
              <div aria-live="polite" style={{
                minHeight: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: '0.4rem', fontSize: 'var(--fs-xs)', fontWeight: '700'
              }}>
                {closed ? (
                  <span style={{ color: 'var(--text-3, #5f6670)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    🔒 {isSaved ? 'נסגר - ההימור שלך נשמר' : 'נסגר - לא הימרת על המשחק הזה'}
                  </span>
                ) : saveFailed ? (
                  <>
                    <span style={{ color: 'var(--bad-fg, #a81f17)' }}>⚠️ לא נשמר</span>
                    <button
                      onClick={() => saveBet(match._id, localBets[match._id])}
                      style={{
                        minHeight: '32px', padding: '0 12px', borderRadius: '8px',
                        border: '1px solid var(--bad-fg, #a81f17)', background: 'var(--bad-bg, #fdecea)',
                        color: 'var(--bad-fg, #a81f17)', fontSize: 'var(--fs-xs)', fontWeight: '700',
                        cursor: 'pointer', WebkitAppearance: 'none', touchAction: 'manipulation'
                      }}
                    >
                      נסה שוב
                    </button>
                  </>
                ) : (isSaving || (hasChanges && isComplete)) ? (
                  <span style={{ color: 'var(--text-3, #5f6670)' }}>שומר...</span>
                ) : hasChanges ? (
                  <span style={{ color: 'var(--text-3, #5f6670)', fontWeight: '600' }}>מלאו את שני הצדדים</span>
                ) : isSaved ? (
                  <span style={{ color: 'var(--good-fg, #1a6b35)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    {/* הווי מצטייר רק ברגע השמירה; אחר כך הוא פשוט שם */}
                    <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true" className={justSaved ? 'draw-check' : undefined}>
                      <path d="M2 7.5 L5.5 11 L12 3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    נשמר
                  </span>
                ) : null}
              </div>
              </div>

              {/* תוצאה סופית */}
              {hasResult && (
                <div style={{
                  marginTop: '0.4rem',
                  paddingTop: '0.4rem',
                  borderTop: '1px solid var(--border, #f0f0f0)',
                  textAlign: 'center',
                  fontSize: 'var(--fs-sm)',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '0.5rem',
                  flexWrap: 'wrap'
                }}>
                  <span style={{ color: 'var(--text-4, #999)', fontSize: 'var(--fs-xs)' }}>תוצאה:</span>
                  <span style={{ fontWeight: '800', fontSize: 'var(--fs-md)', color: 'var(--text, #333)' }}>
                    <Score home={match.result.team1Goals} away={match.result.team2Goals} />
                  </span>
                  {match.result.finalScore && (
                    <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)', fontWeight: 'normal' }}>
                      (<Score home={match.result.finalScore.team1Goals} away={match.result.finalScore.team2Goals} />
                      {match.result.finalScore.penalties && (
                        <>, פנדלים <Score home={match.result.finalScore.penalties.team1} away={match.result.finalScore.penalties.team2} /></>
                      )} לאחר הארכה)
                    </span>
                  )}
                  {isSaved && (
                    <span style={{
                      padding: '2px 10px',
                      borderRadius: '8px',
                      backgroundColor:
                        existingBet.team1Goals == match.result.team1Goals &&
                        existingBet.team2Goals == match.result.team2Goals
                          ? 'var(--good-bg, #d4edda)' : 'var(--bad-bg, #fce4ec)',
                      color:
                        existingBet.team1Goals == match.result.team1Goals &&
                        existingBet.team2Goals == match.result.team2Goals
                          ? 'var(--good-fg, #155724)' : 'var(--bad-fg, #c62828)',
                      fontSize: 'var(--fs-xs)',
                      fontWeight: '700'
                    }}>
                      {existingBet.team1Goals == match.result.team1Goals &&
                       existingBet.team2Goals == match.result.team2Goals
                        ? '🎯 מדויק!' : '❌'}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      </BetSection>

      {/* משחקים שהתחילו: חי עכשיו, ואחריו הסתיימו */}
      {startedSlot}

      <CalendarSheet open={calendarOpen} onClose={() => setCalendarOpen(false)} matches={matches} bets={bets} weekName={selectedWeek?.name} />

      {insightsFor && (
        <MatchInsightsModal
          match={insightsFor.match}
          focusTeam={insightsFor.focusTeam}
          onClose={() => setInsightsFor(null)}
        />
      )}
    </div>
  );
}

export default BettingInterface;
