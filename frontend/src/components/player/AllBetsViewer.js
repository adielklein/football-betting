import Avatar, { useAvatarMap } from '../Avatar';
import React, { useState, useEffect, useRef } from 'react';
import { ExtraTimeTag } from './ExtraTimeBet';
import { BoostTag, BigExactTag, bigExactHit, useWeekRules, loneWolfSet, loneWolfShown, LoneWolfTag } from './Boost';
import { useLocation, useNavigate } from 'react-router-dom';
import TeamLogo from '../TeamLogo';
import TeamShirt, { resultState } from '../TeamShirt';
import { shirtsForMatch } from '../../data/kits';
import LeagueLogo from '../LeagueLogo';
import TvChannels from '../TvChannels';
import ResultNote from '../ResultNote';
import LiveScore from './LiveScore';
import GoalFlash from './GoalFlash';
import useLiveScores from '../../services/useLiveScores';
import useReturnRefresh from '../../services/useReturnRefresh';
import { confettiFrom, once } from '../../services/motion';
import { SkeletonBetCards } from '../Skeleton';
import { showsLiveBadge } from '../../services/liveBetStatus';
import GoalReplay, { GoalChips } from './GoalReplay';
import { useGoalReplays } from '../../services/useGoalReplays';
import MatchInsightsModal from './MatchInsightsModal';
import Score from '../Score';
import { textOn } from '../../services/readableColor';
import { API_URL as API_BASE } from '../../config';
import { weekRevealed, isMatchLocked, nextLockAt, byKickoff } from '../../services/betLock';
import GoliSprite from '../GoliSprite';
import { goliPop } from '../../services/goliPop';
import { REACTIONS, applyReaction, summarize, newReactionsOnMine } from '../../services/betReactions';
import { toast } from '../../services/toast';
import LiveSummary, { liveMineFor, LIVE_TONE } from './LiveSummary';
import BetSection, { useSectionOpen, LiveDot } from './BetSection';

// משחק שהתחיל נחשב "הסתיים" כשיש לו תוצאה, כשהעדכון החי אומר שנגמר,
// או (בלי עדכון חי בכלל) כשעברו שלוש שעות מהפתיחה
const DONE_AFTER_MS = 3 * 3600 * 1000;
export function isMatchDone(match, live, now = Date.now()) {
  const r = match.result;
  if (r && r.team1Goals !== undefined && r.team1Goals !== null) return true;
  if (live && live.status) return live.status !== 'live' && live.status !== 'scheduled';
  const start = new Date(match.fullDate).getTime();
  return Number.isFinite(start) && now - start > DONE_AFTER_MS;
}

// embedded: בתוך לשונית ההימורים, מתחת למשחקים הפתוחים. בלי בוררי עונה/
// חודש/שבוע: מציג את השבוע הנוכחי (currentWeek), ואם אין שבוע פתוח - את
// השבוע האחרון שנחשף. המשחקים שהתחילו מתחלקים ל"חי עכשיו" ו"הסתיימו".
function AllBetsViewer({ weeks, user, active = true, embedded = false, currentWeek = null, onHasStarted }) {
  const navigate = useNavigate();
  const [liveOpen, toggleLive] = useSectionOpen('live');
  const [doneOpen, toggleDone, setDoneOpen] = useSectionOpen('done');
  const avatarMap = useAvatarMap();
  const [selectedWeek, setSelectedWeek] = useState(null);
  const [matches, setMatches] = useState([]);
  const [allBets, setAllBets] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [expandedMatches, setExpandedMatches] = useState({});

  // הגעה מהתראה: "?week=...&match=..." פותח את השבוע ואת המשחק עצמו.
  // לחיצה על התראת בול הובילה עד עכשיו ללשונית ההימורים, שהיא בדיוק
  // המקום שבו אין מה לראות - מי שקלע בול רוצה לראות מה כולם ניחשו
  const { search } = useLocation();
  const focus = new URLSearchParams(search);
  const focusWeekId = focus.get('week');
  const focusMatchId = focus.get('match');
  // הכתובת האחרונה שהמיקוד הוחל עליה. לא דגל בוליאני: כשהאפליקציה כבר
  // פתוחה על הלשונית הזו, התראה נוספת משנה רק את הכתובת ולא טוענת מחדש את
  // הקומפוננטה - ודגל היה מתעלם ממנה
  const focusApplied = useRef(null);
  // כל טעינת שבוע מקבלת מספר, ורק האחרונה רשאית לכתוב למסך. אחרת טעינת
  // ברירת המחדל שחזרה מאוחר דורסת את השבוע שההתראה הפנתה אליו
  const loadSeq = useRef(0);

  const { liveByMatchId, anyLive, goalAtByMatchId, goalByMatchId } = useLiveScores(selectedWeek?._id, active);
  // רק משחקים שכבר התחילו (ואי אפשר עוד להמר עליהם). מה שעוד פתוח - בלשונית ההימורים
  // כללי ליגה מיוחדים של השבוע (לניקוד "אם זה נגמר עכשיו") ומשחק הבוסט שלי
  const weekRules = useWeekRules(selectedWeek?._id);
  const startedMatches = selectedWeek ? matches.filter((m) => isMatchLocked(selectedWeek, m, matches)) : [];
  const doneMatches = startedMatches.filter((m) => isMatchDone(m, liveByMatchId[m._id]));
  const liveMatches = startedMatches.filter((m) => !isMatchDone(m, liveByMatchId[m._id]));
  // לשונית ההימורים צריכה לדעת אם יש כאן מה להראות (כדי לוותר על כרטיס "ממתינים")
  const hasStarted = startedMatches.length > 0;
  // מדווחים רק אחרי שהשבוע נטען, כדי שכרטיס "ממתינים" לא יהבהב בינתיים
  const [loadedFor, setLoadedFor] = useState(null);
  const reportReady = !selectedWeek || loadedFor === selectedWeek._id;
  useEffect(() => { if (embedded && onHasStarted && reportReady) onHasStarted(hasStarted); }, [embedded, hasStarted, reportReady]);
  const nextStart = selectedWeek ? nextLockAt(selectedWeek, matches) : null;
  // היפוך החולצה בלחיצה, לפי משחק וצד
  const [flipAt, setFlipAt] = useState({});
  const [insightsFor, setInsightsFor] = useState(null);
  // 🎬 שידורים חוזרים: השערים של משחקי השבוע, וזה שפתוח עכשיו
  const replays = useGoalReplays(selectedWeek?._id, startedMatches, liveByMatchId, active);
  const [replayFor, setReplayFor] = useState(null);

  const [selectedSeason, setSelectedSeason] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [availableSeasons, setAvailableSeasons] = useState([]);
  const [availableMonths, setAvailableMonths] = useState([]);
  const [filteredWeeks, setFilteredWeeks] = useState([]);

  const API_URL = API_BASE;

  // הלשונית נשארת טעונה; חזרה אליה אחרי יותר מדקה מרעננת ברקע
  useReturnRefresh(active, () => selectedWeek && loadWeekData(selectedWeek._id, { silent: true }));

  // נעילה לפי משחק: ברגע שמשחק מתחיל ההימורים עליו נחשפים בשרת. מי שנשאר
  // במסך מקבל אותם בלי לרענן - טעינה שקטה קצת אחרי שעת הפתיחה
  const nextReveal = selectedWeek ? nextLockAt(selectedWeek, matches) : null;
  useEffect(() => {
    if (!active || !nextReveal || !selectedWeek) return undefined;
    const wait = nextReveal - Date.now() + 3000;
    if (wait > 2 ** 31 - 1) return undefined;
    const t = setTimeout(() => loadWeekData(selectedWeek._id, { silent: true }), Math.max(0, wait));
    return () => clearTimeout(t);
  }, [active, nextReveal, selectedWeek?._id]);

  // חגיגת "מדויק": בפעם הראשונה שהמכשיר הזה רואה תוצאה שניחשת בדיוק, התג
  // נוחת כמו חותמת ומתפרץ קונפטי. פעם אחת לכל משחק, ורק כשהמסך מוצג
  const [stampIds, setStampIds] = useState({});
  useEffect(() => {
    if (!active || matches.length === 0 || allBets.length === 0) return undefined;
    // רק שבוע מהשבועיים האחרונים. בלי זה, אחרי העדכון, דפדוף בשבועות ישנים
    // היה מפעיל קונפטי על כל פגיעה מדויקת אי-פעם
    const lock = selectedWeek?.lockTime ? new Date(selectedWeek.lockTime).getTime() : 0;
    if (!lock || Date.now() - lock > 14 * 24 * 3600 * 1000) return undefined;
    const fresh = matches.filter((m) => {
      if (!m.result || m.result.team1Goals === undefined) return false;
      const mine = allBets.find((b) => (b.userId?._id || b.userId) === user.id && (b.matchId?._id || b.matchId) === m._id);
      const p = mine?.prediction;
      return p && p.team1Goals === m.result.team1Goals && p.team2Goals === m.result.team2Goals && once(`exact:${m._id}`);
    });
    if (fresh.length === 0) return undefined;
    setStampIds((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((m) => [m._id, true])) }));
    // אחרי הציור, כדי שהקונפטי ייצא מהתג עצמו
    const t = setTimeout(() => {
      const badge = document.getElementById(`exact-badge-${fresh[0]._id}`);
      confettiFrom(badge);
      goliPop({ mood: 'celebrate', text: fresh.length > 1 ? `${fresh.length} בולים! 🎯 איזה שבוע` : 'בול! 🎯 תוצאה מדויקת' });
      // וגביע זהב תלת-ממדי שקופץ מהתג
      import('../TrophyPop').then((m) => m.trophyFrom(badge));
    }, 150);
    return () => clearTimeout(t);
  }, [active, matches, allBets, user.id, selectedWeek?.lockTime]);

  useEffect(() => {
    if (embedded || !weeks || weeks.length === 0) return;
    const lockedWeeks = weeks.filter(w => {
      // נחשף מרגע שמשחק אחד לפחות ננעל (services/betLock.js)
      return weekRevealed(w);
    });
    const seasons = [...new Set(lockedWeeks.map(w => w.season || '2025-26'))].sort().reverse();
    setAvailableSeasons(seasons);
    if (!selectedSeason && seasons.length > 0) setSelectedSeason(seasons[0]);
  }, [weeks]);

  useEffect(() => {
    if (embedded || !weeks || !selectedSeason) return;
    const lockedWeeks = weeks.filter(w => {
      // נחשף מרגע שמשחק אחד לפחות ננעל (services/betLock.js)
      return weekRevealed(w);
    });
    const weeksInSeason = lockedWeeks.filter(w => (w.season || '2025-26') === selectedSeason);
    // Sort months by actual most recent week date, not month number
    const monthLatestDate = {};
    weeksInSeason.forEach(w => {
      const date = new Date(w.createdAt).getTime();
      if (!monthLatestDate[w.month] || date > monthLatestDate[w.month]) {
        monthLatestDate[w.month] = date;
      }
    });
    const months = [...new Set(weeksInSeason.map(w => w.month))].sort((a, b) => monthLatestDate[b] - monthLatestDate[a]);
    setAvailableMonths(months);
    if (!selectedMonth && months.length > 0) setSelectedMonth(months[0]);
  }, [weeks, selectedSeason]);

  useEffect(() => {
    if (embedded || !weeks) return;
    let filtered = weeks.filter(w => {
      // נחשף מרגע שמשחק אחד לפחות ננעל (services/betLock.js)
      return weekRevealed(w);
    });
    if (selectedSeason) filtered = filtered.filter(w => (w.season || '2025-26') === selectedSeason);
    if (selectedMonth) filtered = filtered.filter(w => w.month === selectedMonth);
    filtered = filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    setFilteredWeeks(filtered);
    if (filtered.length > 0 && !selectedWeek) {
      setSelectedWeek(filtered[0]);
      loadWeekData(filtered[0]._id);
    } else if (filtered.length === 0) {
      setSelectedWeek(null); setMatches([]); setAllBets([]); setUsers([]);
    }
  }, [weeks, selectedSeason, selectedMonth]);

  // השבוע שמוצג במצב משולב: השבוע הפתוח להימורים, ואם אין - האחרון שנחשף.
  // כשהגענו מהתראה לשבוע אחר, הוא נשאר עד שחוזרים לשבוע הנוכחי
  const embeddedTarget = embedded && weeks
    ? (currentWeek || [...weeks].filter((w) => weekRevealed(w)).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null)
    : null;
  useEffect(() => {
    if (!embedded || !weeks) return;
    if (focusWeekId && focusApplied.current === search) return;
    if ((embeddedTarget?._id || null) === (selectedWeek?._id || null)) return;
    setSelectedWeek(embeddedTarget);
    if (embeddedTarget) loadWeekData(embeddedTarget._id);
    else { setMatches([]); setAllBets([]); setUsers([]); }
  }, [embedded, weeks, embeddedTarget?._id, search]);

  // השבוע שאליו הפנתה ההתראה גובר על ברירת המחדל, וגם על הסינון: אם
  // הוא בחודש אחר, הסינון היה מסתיר אותו
  useEffect(() => {
    if (focusApplied.current === search || !focusWeekId || !weeks || weeks.length === 0) return;

    // רק שבוע נעול - אותו כלל שקובע אילו שבועות מופיעים כאן בכלל. בלעדיו
    // קישור היה יכול לחשוף הימורים של שבוע שעוד פתוח להימורים
    const target = weeks.find((w) => w._id === focusWeekId);
    const isLocked = weekRevealed(target);
    if (!isLocked) return;

    focusApplied.current = search;
    setSelectedSeason(target.season || '2025-26');
    setSelectedMonth(target.month);
    setSelectedWeek(target);
    loadWeekData(target._id);
  }, [weeks, focusWeekId, search]);

  // ואחרי שהמשחקים נטענו - פתיחה וגלילה אליו
  useEffect(() => {
    if (!focusMatchId || matches.length === 0) return;
    if (!matches.some((m) => m._id === focusMatchId)) return;

    setExpandedMatches((prev) => (prev[focusMatchId] ? prev : { ...prev, [focusMatchId]: true }));
    // מקטע מקופל היה מסתיר את המשחק שההתראה הפנתה אליו
    if (embedded) setDoneOpen(true);

    // אחרי הציור, אחרת האלמנט עוד לא במקומו
    const timer = setTimeout(() => {
      document.getElementById(`match-${focusMatchId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => clearTimeout(timer);
  }, [matches, focusMatchId, search]);

  const loadWeekData = async (weekId, { silent = false } = {}) => {
    const seq = ++loadSeq.current;
    if (!weekId) { setMatches([]); setAllBets([]); setUsers([]); return; }
    try {
      if (!silent) setLoading(true);
      // השחקנים המוחרגים - במקביל לשאר, לא אחריהם
      const weekData = weeks?.find(w => w._id === weekId);
      const weekMonth = weekData?.month || selectedMonth;
      const weekSeason = weekData?.season || selectedSeason || '2025-26';
      const exclusions = weekMonth && weekSeason
        ? fetch(`${API_URL}/exclusions?month=${weekMonth}&season=${weekSeason}`)
          .then((r) => (r.ok ? r.json() : [])).catch(() => [])
        : Promise.resolve([]);
      const [matchesResponse, betsResponse, usersResponse, excl] = await Promise.all([
        fetch(`${API_URL}/matches/week/${weekId}`),
        fetch(`${API_URL}/bets/week/${weekId}`),
        fetch(`${API_URL}/auth/users`),
        exclusions
      ]);
      const [matchesData, betsData, usersData] = await Promise.all([
        matchesResponse.json(), betsResponse.json(), usersResponse.json()
      ]);
      const excludedIds = Array.isArray(excl) ? excl : [];

      if (seq !== loadSeq.current) return; // נטען בינתיים שבוע אחר
      // לפי מועד המשחק, כמו המשחקים הפתוחים מעליהם
      setMatches(Array.isArray(matchesData) ? byKickoff(matchesData) : []);
      setAllBets(Array.isArray(betsData) ? betsData : []);
      // הגיבו על ההימורים שלי מאז הביקור האחרון - הודעה קטנה אחת
      try {
        const key = `reactions_seen_at:${user.id}`;
        const since = Number(localStorage.getItem(key) || 0);
        const fresh = since ? newReactionsOnMine(Array.isArray(betsData) ? betsData : [], user.id, since) : [];
        if (fresh.length > 0) {
          const emojis = [...new Set(fresh.map((f) => f.emoji))].join('');
          toast.info(`${emojis} ${fresh.length === 1 ? 'תגובה חדשה' : `${fresh.length} תגובות חדשות`} על ההימורים שלך`);
        }
        localStorage.setItem(key, String(Date.now()));
      } catch (e) { /* בלי שמירה */ }
      setUsers(usersData.filter(u => u.role !== 'admin' && !excludedIds.includes(u._id)));
    } catch (error) {
      console.error('Error loading week data:', error);
      if (seq !== loadSeq.current) return;
      setMatches([]); setAllBets([]); setUsers([]);
    } finally { if (seq === loadSeq.current) { setLoading(false); setLoadedFor(weekId); } }
  };

  const getLeagueColor = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.color) return match.leagueId.color;
    return { 'english': '#dc3545', 'spanish': '#007bff', 'world': '#6f42c1' }[match.league] || '#6c757d';
  };

  const getLeagueName = (match) => {
    if (match.leagueId && typeof match.leagueId === 'object' && match.leagueId.name) return match.leagueId.name;
    return { 'english': 'פרמיירליג', 'spanish': 'לה ליגה', 'world': 'ליגת העל' }[match.league] || 'ליגה';
  };

  // תגובות: פיקר פתוח להימור אחד בכל פעם; העדכון אופטימי והשרת מאשר
  const [reactFor, setReactFor] = useState(null);
  const react = async (bet, emoji) => {
    setReactFor(null);
    const before = bet.reactions || [];
    const after = applyReaction(before, user.id, emoji);
    const setFor = (reactions) => setAllBets((prev) => prev.map((b) => (b._id === bet._id ? { ...b, reactions } : b)));
    setFor(after);
    try {
      const res = await fetch(`${API_URL}/bets/${bet._id}/react`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emoji })
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.message || 'התגובה לא נשמרה');
      }
    } catch (e) {
      setFor(before);
      toast.error(e.message || 'התגובה לא נשמרה');
    }
  };

  const getBetForUserAndMatch = (userId, matchId) => {
    return allBets.find(bet => bet.userId && bet.userId._id === userId && bet.matchId && bet.matchId._id === matchId);
  };
  // 🐺 נגד הזרם - בלי מנהלים ובוט, כמו בשרת
  const wolves = weekRules?.contrarian ? loneWolfSet(allBets, (uid, b) => !['admin', 'bot'].includes(b.userId?.role)) : new Set();
  const isWolf = (userId, matchId) => wolves.has(`${userId}:${matchId}`);
  const hasRes = (m) => m.result && m.result.team1Goals != null;
  const myBoostId = (allBets.find((b) => b.boost && b.userId && b.userId._id === user.id && b.matchId) || {}).matchId?._id || null;

  const calculateMatchPoints = (prediction, result, odds) => {
    if (!prediction || !result || result.team1Goals === undefined) return 0;
    const predOutcome = prediction.team1Goals > prediction.team2Goals ? 'home' : prediction.team1Goals < prediction.team2Goals ? 'away' : 'draw';
    const resultOutcome = result.team1Goals > result.team2Goals ? 'home' : result.team1Goals < result.team2Goals ? 'away' : 'draw';
    const hasOdds = odds && (odds.homeWin || odds.draw || odds.awayWin);
    if (hasOdds) {
      let relevantOdd = 1;
      if (resultOutcome === 'home' && odds.homeWin) relevantOdd = odds.homeWin;
      else if (resultOutcome === 'draw' && odds.draw) relevantOdd = odds.draw;
      else if (resultOutcome === 'away' && odds.awayWin) relevantOdd = odds.awayWin;
      if (prediction.team1Goals === result.team1Goals && prediction.team2Goals === result.team2Goals) return Math.round(relevantOdd * 2 / 3 * 10) / 10;
      if (predOutcome === resultOutcome) return Math.round(relevantOdd / 3 * 10) / 10;
      return 0;
    }
    if (prediction.team1Goals === result.team1Goals && prediction.team2Goals === result.team2Goals) return 3;
    if (predOutcome === resultOutcome) return 1;
    return 0;
  };

  const months = [
    { value: 1, label: 'ינואר' }, { value: 2, label: 'פברואר' }, { value: 3, label: 'מרץ' },
    { value: 4, label: 'אפריל' }, { value: 5, label: 'מאי' }, { value: 6, label: 'יוני' },
    { value: 7, label: 'יולי' }, { value: 8, label: 'אוגוסט' }, { value: 9, label: 'ספטמבר' },
    { value: 10, label: 'אוקטובר' }, { value: 11, label: 'נובמבר' }, { value: 12, label: 'דצמבר' }
  ];

  const getPointsBadge = (points, isExact) => {
    if (points === 0) return { bg: '#fce4ec', color: '#c62828', text: `❌ 0` };
    if (isExact) return { bg: '#e8f5e9', color: '#2e7d32', text: `🎯 +${points}` };
    return { bg: '#e3f2fd', color: '#1565c0', text: `✅ +${points}` };
  };

  // משחק שנגמר והניחוש שלי בו היה בול: מסגרת זהב ותג "בול!" בפינה
  const isFinishedExact = (match) => {
    if (!match.result || match.result.team1Goals === undefined) return false;
    if (showsLiveBadge(liveByMatchId[match._id], match.result)) return false;
    const p = getBetForUserAndMatch(user.id, match._id)?.prediction;
    return !!p && p.team1Goals === match.result.team1Goals && p.team2Goals === match.result.team2Goals;
  };

  const renderMatch = (match, matchIndex) => {
    const goldExact = isFinishedExact(match);
    return (
                <div key={match._id} id={`match-${match._id}`} className={goldExact ? 'card card--bul' : 'card'} style={{
                  padding: '0.65rem',
                  position: 'relative',
                  marginTop: goldExact ? '8px' : undefined,
                  animation: `slideUp 0.3s ease ${Math.min(matchIndex, 7) * 0.08}s both`,
                  // המשחק שהגענו אליו מהתראה, כדי שיהיה ברור לאן נחתנו
                  // בזמן משחק: מסגרת לפי ההימור שלי (ירוק בול, צהוב כיוון)
                  boxShadow: focusMatchId === match._id
                    ? '0 0 0 2px var(--theme-primary, #007bff)'
                    : goldExact
                    ? '0 0 0 2px #facc15, 0 0 22px rgba(250,204,21,.5)'
                    : (() => {
                      const myB = getBetForUserAndMatch(user.id, match._id);
                      const lm = liveMineFor(match, liveByMatchId[match._id], myB?.prediction, { rules: weekRules, boost: !!myB?.boost, extraTime: myB?.extraTime });
                      return lm ? LIVE_TONE[lm.status].glow : undefined;
                    })()
                }}>
                  {goldExact && <span className="bul-tag" aria-label="ניחוש מדויק">🎯 בול!</span>}
                  <GoalFlash at={goalAtByMatchId[match._id]} />
                  {/* כותרת משחק - לחיץ */}
                  {(() => {
                    const myBet = getBetForUserAndMatch(user.id, match._id);
                    let myPoints = 0;
                    let myExact = false;
                    if (myBet && match.result && match.result.team1Goals !== undefined) {
                      myPoints = myBet.points !== undefined && myBet.points !== null ? myBet.points : calculateMatchPoints(myBet.prediction, match.result, match.odds);
                      myExact = myBet.prediction && myBet.prediction.team1Goals === match.result.team1Goals && myBet.prediction.team2Goals === match.result.team2Goals;
                    }
                    const myBadge = getPointsBadge(myPoints, myExact);
                    return (
                  <div style={{ cursor: 'pointer' }} onClick={() => setExpandedMatches(prev => ({ ...prev, [match._id]: !prev[match._id] }))}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #999)', transition: 'transform 0.2s', transform: expandedMatches[match._id] ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <LeagueLogo league={match.leagueId} size={14} />
                          <span style={{
                            padding: '2px 8px', backgroundColor: getLeagueColor(match), color: textOn(getLeagueColor(match)),
                            borderRadius: '6px', fontSize: 'var(--fs-xs)', fontWeight: '700',
                            boxShadow: `0 2px 4px ${getLeagueColor(match)}33`
                          }}>{getLeagueName(match)}</span>
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        {myBet && myBet.boost && weekRules?.boost && <BoostTag multiplier={weekRules.boost.multiplier} />}
                        {myBet && bigExactHit(weekRules, myBet.prediction, match.result, match.odds) && <BigExactTag rules={weekRules} />}
                        {myBet && isWolf(user.id, match._id) && loneWolfShown(weekRules, myBet.prediction, match.result) && <LoneWolfTag rules={weekRules} won={hasRes(match)} />}
                        {myBet && <ExtraTimeTag rules={weekRules} bet={myBet} result={match.result} />}
                        {myBet && match.result && match.result.team1Goals !== undefined && (
                          <span
                            id={myExact ? `exact-badge-${match._id}` : undefined}
                            className={myExact && stampIds[match._id] ? 'stamp-in' : undefined}
                            style={{
                              padding: '1px 6px', borderRadius: '6px', fontSize: 'var(--fs-xs)', fontWeight: '700',
                              backgroundColor: myBadge.bg, color: myBadge.color
                            }}>{myBadge.text}</span>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                          {showsLiveBadge(liveByMatchId[match._id], match.result) ? (
                            <LiveScore live={liveByMatchId[match._id]} prediction={myBet && myBet.prediction} result={match.result} compact />
                          ) : (
                            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', fontWeight: '500' }}>{match.date} • {match.time}</span>
                          )}
                          <TvChannels match={match} />
                        </div>
                      </div>
                    </div>

                    {/* שלוש עמודות, כמו בכרטיס ההימור: כל קבוצה בקצה שלה - חולצה
                        ומתחתיה השם - והאמצע ל"נגד" ולהימור שלך. ב-RTL העמודה
                        הראשונה היא הימנית, כלומר הקבוצה הראשונה מימין */}
                    <div style={{
                      display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center',
                      gap: '0.4rem', marginBottom: '0.35rem', color: 'var(--text, #333)'
                    }}>
                      {[1, 2].map((n) => {
                        const name = match[`team${n}`];
                        const logo = match[`team${n}LogoUrl`];
                        const shirt = shirtsForMatch(match)[`team${n}`];
                        const team = (
                          <button
                            key={n}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              // רק היפוך. הנתונים - מכפתור "נתונים" באמצע הכרטיס
                              setFlipAt((prev) => ({ ...prev, [`${match._id}-${n}`]: Date.now() }));
                            }}
                            aria-label={name}
                            style={{
                              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                              minWidth: 0, background: 'transparent', border: 'none', padding: '2px 4px',
                              borderRadius: '10px', font: 'inherit', color: 'inherit',
                              fontWeight: 700, fontSize: 'var(--fs-sm)', lineHeight: 1.2, cursor: 'pointer',
                              WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation',
                              gridColumn: n === 1 ? 1 : 3, gridRow: 1
                            }}
                          >
                            {shirt ? (
                              <TeamShirt
                                {...shirt} size={42} shine
                                state={resultState(match, n)}
                                jumpAt={goalByMatchId[match._id]?.side === n ? goalByMatchId[match._id].at : 0}
                                flipAt={flipAt[`${match._id}-${n}`] || 0}
                              ><TeamLogo name={name} src={logo} size={9} /></TeamShirt>
                            ) : (
                              <TeamLogo name={name} src={logo} size={24} />
                            )}
                            {/* עד שתי שורות: המילה השנייה ("סיטי"/"יונייטד") מבדילה בין קבוצות */}
                            <span style={{
                              maxWidth: '100%', textAlign: 'center',
                              display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2,
                              overflow: 'hidden', overflowWrap: 'anywhere'
                            }}>{name}</span>
                          </button>
                        );
                        return team;
                      })}
                      <div style={{ gridColumn: 2, gridRow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                        {/* כמו בסרטון: התוצאה גדולה באמצע בין שתי החולצות, וההימור
                            שלך קטן מתחתיה. לפני שיש תוצאה - "נגד" */}
                        {match.result && match.result.team1Goals !== undefined ? (
                          <>
                            <span style={{
                              fontSize: 'calc(var(--fs-lg) * 1.35)', fontWeight: 900, lineHeight: 1,
                              color: 'var(--text, #222)', letterSpacing: '1px', whiteSpace: 'nowrap'
                            }}>
                              <Score home={match.result.team1Goals} away={match.result.team2Goals} />
                            </span>
                          </>
                        ) : (
                          <span style={{ color: 'var(--text-4, #999)', fontWeight: 600, fontSize: 'var(--fs-xs)' }}>נגד</span>
                        )}
                        {myBet && myBet.prediction && (
                          <span style={{
                            fontSize: 'var(--fs-xs)', padding: '1px 8px', whiteSpace: 'nowrap',
                            borderRadius: '999px', fontWeight: '800',
                            // ההימור שלי בצבע ערכת הנושא, כמו השורה שלי בטבלה
                            backgroundColor: 'var(--theme-tile, #3b5bdb)', color: 'var(--theme-tile-fg, #fff)'
                          }}>
                            <span style={{ fontSize: 'var(--fs-xs)', opacity: 0.7, fontWeight: 700 }}>שלך </span>
                            <Score home={myBet.prediction.team1Goals} away={myBet.prediction.team2Goals} />
                          </span>
                        )}
                        <button
                          type="button"
                          className="stats-pill"
                          style={{ minHeight: '26px', padding: '0 10px' }}
                          onClick={(e) => { e.stopPropagation(); setInsightsFor({ match, focusTeam: 1 }); }}
                          aria-label={`נתונים על ${match.team1} נגד ${match.team2}`}
                        >
                          <span aria-hidden="true">📊</span> נתונים
                        </button>
                      </div>
                    </div>
                    {/* משחק שנמשך מעבר ל-90: בלי ההערה התוצאה נראתה שגויה מול
                        הטלוויזיה. מתחת לשורה ולא באמצע, כי הטקסט ארוך */}
                    {match.result && match.result.team1Goals !== undefined && (
                      <ResultNote result={match.result} style={{ textAlign: 'center', marginBottom: '0.2rem' }} />
                    )}
                    <GoalChips goals={replays[match._id]?.goals} onOpen={(goal) => setReplayFor({ match, goal, venue: replays[match._id].venue, prediction: myBet?.prediction })} />

                  </div>
                    );
                  })()}

                  {expandedMatches[match._id] && (<div>
                  {/* יחסים */}
                  {match.odds && (match.odds.homeWin || match.odds.draw || match.odds.awayWin) && (
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '0.25rem', marginBottom: '0.3rem' }}>
                      {[
                        { label: '1', value: match.odds.homeWin, bg: '#eef4ff', color: '#2b5bb8' },
                        { label: 'X', value: match.odds.draw, bg: '#fef6e6', color: '#8a5300' },
                        { label: '2', value: match.odds.awayWin, bg: '#edf7ee', color: '#1f6b2e' }
                      ].map(odd => (
                        <span key={odd.label} style={{ padding: '2px 8px', backgroundColor: odd.bg, borderRadius: '8px', fontSize: 'var(--fs-xs)', color: odd.color, fontWeight: '700' }}>
                          {odd.label}: {odd.value || '-'}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* הימורים של כל השחקנים */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', borderTop: '1px solid var(--border, #f0f0f0)', paddingTop: '0.35rem' }}>
                    {users.map(player => {
                      const bet = getBetForUserAndMatch(player._id, match._id);
                      let points = 0;
                      let isExact = false;
                      if (bet && match.result && match.result.team1Goals !== undefined) {
                        points = bet.points !== undefined && bet.points !== null ? bet.points : calculateMatchPoints(bet.prediction, match.result, match.odds);
                        isExact = bet.prediction && bet.prediction.team1Goals === match.result.team1Goals && bet.prediction.team2Goals === match.result.team2Goals;
                      }
                      const isMe = player._id === user.id;
                      const badge = getPointsBadge(points, isExact);

                      const canSee = bet && bet.prediction && !bet.hidden && isMatchLocked(selectedWeek, match, matches);
                      const rs = canSee ? summarize(bet.reactions, user.id) : null;
                      const rsList = rs ? Object.entries(rs.counts) : [];
                      return (
                        <div key={player._id}>
                        <div style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '0.3rem 0.4rem',
                          // השורה שלי: פס בצבע ערכת הנושא, כמו בטבלה
                          backgroundColor: isMe ? 'var(--theme-tile, #3b5bdb)' : 'transparent',
                          backgroundImage: isMe ? 'linear-gradient(100deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12))' : undefined,
                          boxShadow: isMe ? '0 2px 8px rgba(0,0,0,0.15)' : undefined,
                          borderRadius: '6px', fontSize: 'var(--fs-sm)'
                        }}>
                          <Avatar id={avatarMap.byId.get(String(player._id)) || avatarMap.byName.get(player.name)} name={player.name} size={28} crest style={{ marginInlineEnd: 6 }} />
                          <span style={{
                            fontWeight: isMe ? '700' : '400', flex: 1, minWidth: 0,
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: isMe ? 'var(--theme-tile-fg, #fff)' : 'var(--text-2, #444)'
                          }}>
                            {player.name}
                            {isMe && <span style={{ color: 'var(--theme-tile-fg, #fff)', opacity: 0.8, fontSize: 'var(--fs-xs)' }}> (אני)</span>}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                            {bet && bet.hidden ? (
                              // הימור של אחר על משחק שעוד לא התחיל - השרת לא שולח את התוצאה
                              <span style={{ color: 'var(--text-3, #8b93a1)', fontSize: 'var(--fs-xs)', fontWeight: 700 }}>✓ יש הימור 🔒</span>
                            ) : bet && bet.prediction ? (
                              <span style={{ fontFamily: 'monospace', fontWeight: '800', fontSize: 'var(--fs-sm)', minWidth: '36px', textAlign: 'center', color: isMe ? 'var(--theme-tile-fg, #fff)' : 'var(--text, #333)' }}>
                                <Score home={bet.prediction.team1Goals} away={bet.prediction.team2Goals} />
                              </span>
                            ) : null}
                            {bet && bet.prediction && !bet.hidden && bet.boost && weekRules?.boost && <BoostTag multiplier={weekRules.boost.multiplier} />}
                            {bet && !bet.hidden && bigExactHit(weekRules, bet.prediction, match.result, match.odds) && <BigExactTag rules={weekRules} short />}
                            {bet && !bet.hidden && isWolf(player._id, match._id) && loneWolfShown(weekRules, bet.prediction, match.result) && <LoneWolfTag rules={weekRules} short won={hasRes(match)} />}
                            {bet && !bet.hidden && <ExtraTimeTag rules={weekRules} bet={bet} result={match.result} />}
                            {!(bet && (bet.hidden || bet.prediction)) && (
                              <span style={{ color: isMe ? 'var(--theme-tile-fg, #fff)' : 'var(--text-4, #ccc)', opacity: isMe ? 0.8 : 1, fontSize: 'var(--fs-xs)' }}>אין הימור</span>
                            )}
                            {bet && match.result && match.result.team1Goals !== undefined && (
                              <span style={{
                                padding: '1px 6px', borderRadius: '6px', fontSize: 'var(--fs-xs)', fontWeight: '700',
                                minWidth: '38px', textAlign: 'center',
                                backgroundColor: badge.bg, color: badge.color
                              }}>
                                {badge.text}
                              </span>
                            )}
                            {canSee && !isMe && (
                              <button type="button" onClick={() => setReactFor(reactFor === bet._id ? null : bet._id)}
                                aria-label={`להגיב על ההימור של ${player.name}`} aria-expanded={reactFor === bet._id}
                                style={{
                                  border: 'none', background: 'var(--surface-3, #eef0f3)', borderRadius: '999px', width: 26, height: 22,
                                  fontSize: '0.8rem', lineHeight: 1, cursor: 'pointer', padding: 0, opacity: rs.mine ? 0.55 : 1
                                }}>☺︎</button>
                            )}
                          </div>
                        </div>
                        {/* תגובות שהתקבלו, ובחירת תגובה */}
                        {(rsList.length > 0 || reactFor === bet?._id) && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', padding: '1px 0.4rem 4px' }}>
                            {rsList.map(([emo, n]) => (
                              <button key={emo} type="button" disabled={isMe} onClick={() => react(bet, emo)}
                                aria-label={`${emo} ${n}${rs.mine === emo ? ' (התגובה שלך)' : ''}`}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: 3, padding: '1px 7px', borderRadius: '999px',
                                  fontSize: 'var(--fs-xs)', fontWeight: 700, cursor: isMe ? 'default' : 'pointer', fontFamily: 'inherit',
                                  background: rs.mine === emo ? 'var(--theme-tile-soft, #fdf0f4)' : 'var(--surface-2, #f4f5f8)',
                                  border: `1.5px solid ${rs.mine === emo ? 'var(--theme-primary, #a50044)' : 'transparent'}`, color: 'var(--text, #333)'
                                }}>{emo} {n}</button>
                            ))}
                            {reactFor === bet?._id && (
                              <span role="group" aria-label="בחר תגובה" style={{
                                display: 'inline-flex', gap: 2, padding: '3px 6px', borderRadius: '999px', background: 'var(--surface, #fff)',
                                boxShadow: '0 6px 20px rgba(0,0,0,0.18)', animation: 'scaleIn .18s ease both'
                              }}>
                                {REACTIONS.map((emo) => (
                                  <button key={emo} type="button" onClick={() => react(bet, emo)} aria-label={emo} style={{
                                    border: 'none', background: rs.mine === emo ? 'var(--surface-3, #eef0f3)' : 'transparent', borderRadius: '50%',
                                    width: 34, height: 34, fontSize: '1.25rem', cursor: 'pointer', padding: 0
                                  }}>{emo}</button>
                                ))}
                              </span>
                            )}
                          </div>
                        )}
                        </div>
                      );
                    })}
                  </div>
                  </div>)}
                </div>
  );
  };

  if (embedded) {
    // בטעינה הראשונה של שבוע שכבר יש בו משחקים שהתחילו - שלד במקום חור ריק
    if (selectedWeek && loadedFor !== selectedWeek._id && weekRevealed(selectedWeek)) {
      return <div style={{ marginTop: '0.6rem' }}><SkeletonBetCards cards={2} finished label="טוען משחקים שהתחילו..." /></div>;
    }
    if (!selectedWeek || startedMatches.length === 0) return null;
    const isOtherWeek = currentWeek ? selectedWeek._id !== currentWeek._id : (embeddedTarget && selectedWeek._id !== embeddedTarget._id);
    const summary = (
      <LiveSummary
        weekId={selectedWeek._id} matches={startedMatches} userId={user.id} active={active} anyLive={anyLive}
        myPredictions={Object.fromEntries(startedMatches.map((m) => [m._id, getBetForUserAndMatch(user.id, m._id)?.prediction]))} myExtraTime={Object.fromEntries(startedMatches.map((m) => [m._id, getBetForUserAndMatch(user.id, m._id)?.extraTime]))}
        liveByMatchId={liveByMatchId} goalByMatchId={goalByMatchId} rules={weekRules} boostMatchId={myBoostId}
      />
    );
    return (
      <div>
        {/* הגענו מהתראה לשבוע שאינו הנוכחי */}
        {isOtherWeek && (
          <div className="pitch-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', margin: '0.6rem 0 0' }}>
            <span style={{ fontWeight: 700, fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>📅 {selectedWeek.name}</span>
            <button type="button" onClick={() => navigate('/betting')} style={{
              border: 'none', borderRadius: '10px', padding: '4px 10px', fontWeight: 700, fontSize: 'var(--fs-xs)', cursor: 'pointer', fontFamily: 'inherit',
              background: 'var(--surface-3, #eef0f3)', color: 'var(--text-2, #3d434c)'
            }}>חזרה לשבוע הנוכחי ✕</button>
          </div>
        )}
        {liveMatches.length > 0 && (
          <BetSection id="live" icon={<LiveDot />} title="חי עכשיו" count={liveMatches.length} open={liveOpen} onToggle={toggleLive}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {summary}
              {liveMatches.map(renderMatch)}
            </div>
          </BetSection>
        )}
        {doneMatches.length > 0 && (
          <BetSection id="done" icon="✅" title="הסתיימו" count={doneMatches.length} open={doneOpen} onToggle={toggleDone}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {liveMatches.length === 0 && summary}
              {doneMatches.map(renderMatch)}
              <div style={{ textAlign: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #bbb)', padding: '0.25rem' }}>
                🎯 מדויק | ✅ כיוון נכון | ❌ שגוי
              </div>
            </div>
          </BetSection>
        )}
        {replayFor && <GoalReplay {...replayFor} onClose={() => setReplayFor(null)} />}
        {insightsFor && (
          <MatchInsightsModal match={insightsFor.match} focusTeam={insightsFor.focusTeam} onClose={() => setInsightsFor(null)} />
        )}
      </div>
    );
  }

  return (
    <div>
      {/* סינונים */}
      <div className="card" style={{ marginBottom: '0.75rem', padding: '0.75rem' }}>
        <h2 style={{ fontSize: 'var(--fs-md)', margin: '0 0 0.5rem 0', fontWeight: '700' }}>👥 הימורים של כל השחקנים</h2>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', marginBottom: '0.4rem' }}>
          <select value={selectedSeason} onChange={(e) => { setSelectedSeason(e.target.value); setSelectedMonth(''); setSelectedWeek(null); }}
            className="input" style={{ width: '100%', fontSize: 'var(--fs-sm)', padding: '0.4rem', borderRadius: '10px' }}>
            <option value="">כל העונות</option>
            {availableSeasons.map(s => <option key={s} value={s}>עונת {s}</option>)}
          </select>
          <select value={selectedMonth} onChange={(e) => { setSelectedMonth(parseInt(e.target.value) || ''); setSelectedWeek(null); }}
            className="input" style={{ width: '100%', fontSize: 'var(--fs-sm)', padding: '0.4rem', borderRadius: '10px' }}
            disabled={!selectedSeason || availableMonths.length === 0}>
            <option value="">כל החודשים</option>
            {availableMonths.map(m => <option key={m} value={m}>{months.find(x => x.value === m)?.label}</option>)}
          </select>
        </div>

        <select value={selectedWeek?._id || ''} onChange={(e) => {
          const week = filteredWeeks.find(w => w._id === e.target.value);
          setSelectedWeek(week || null);
          if (week) loadWeekData(week._id);
        }} className="input" style={{ width: '100%', fontSize: 'var(--fs-sm)', padding: '0.4rem', borderRadius: '10px' }}
          disabled={filteredWeeks.length === 0}>
          <option value="">בחר שבוע נעול ({filteredWeeks.length} זמינים)</option>
          {filteredWeeks.map(w => <option key={w._id} value={w._id}>{w.name} - {months.find(m => m.value === w.month)?.label}</option>)}
        </select>

        {filteredWeeks.length === 0 && selectedSeason && (
          <div style={{ padding: '0.5rem', backgroundColor: 'var(--warn-bg, #fff8e1)', borderRadius: '8px', fontSize: 'var(--fs-sm)', color: 'var(--warn-fg, #f57f17)', marginTop: '0.4rem', border: '1px solid #ffe082' }}>
            אין שבועות נעולים עבור הסינון הנבחר
          </div>
        )}
      </div>

      {!selectedWeek && filteredWeeks.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem', background: 'var(--info-bg, #f8f9ff)' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.4rem' }}><GoliSprite mood="sleep" talk={false} size={84} /></div>
          <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)', margin: 0 }}>ההימורים של כולם ייחשפו כשהמשחקים יתחילו</p>
        </div>
      ) : !selectedWeek ? (
        <div className="card" style={{ textAlign: 'center', padding: '1.5rem' }}>
          <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)', margin: 0 }}>בחר שבוע מהרשימה למעלה</p>
        </div>
      ) : loading ? (
        <SkeletonBetCards cards={3} finished label="טוען הימורים..." />
      ) : (
        <div>
          <div className="pitch-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <span style={{ fontWeight: '700', fontSize: 'var(--fs-sm)', color: 'var(--text, #333)' }}>{selectedWeek.name}</span>
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--warn-fg, #f57f17)', backgroundColor: 'var(--warn-bg, #fff8e1)', padding: '3px 10px', borderRadius: '10px', fontWeight: '700', border: '1px solid #ffe082' }}>
              {selectedWeek.locked || (selectedWeek.lockTime && Date.now() >= new Date(selectedWeek.lockTime).getTime()) ? '🔒 נעול' : '⏳ נחשף משחק אחרי משחק'}
            </span>
          </div>

          {matches.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '1rem' }}>
              <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)', margin: 0 }}>אין משחקים בשבוע זה</p>
            </div>
          ) : startedMatches.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '1.6rem 1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.4rem' }}><GoliSprite mood="sleep" talk={false} size={76} /></div>
              <p style={{ color: 'var(--text-3, #888)', fontSize: 'var(--fs-sm)', margin: 0 }}>
                עוד לא התחיל אף משחק בשבוע הזה. ההימורים של כולם ייחשפו כשמשחק יתחיל
                {nextStart ? ` (${new Date(nextStart).toLocaleString('he-IL', { weekday: 'long', hour: '2-digit', minute: '2-digit' })})` : ''}.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <LiveSummary
                weekId={selectedWeek._id} matches={startedMatches} userId={user.id} active={active} anyLive={anyLive}
                myPredictions={Object.fromEntries(startedMatches.map((m) => [m._id, getBetForUserAndMatch(user.id, m._id)?.prediction]))} myExtraTime={Object.fromEntries(startedMatches.map((m) => [m._id, getBetForUserAndMatch(user.id, m._id)?.extraTime]))}
                liveByMatchId={liveByMatchId} goalByMatchId={goalByMatchId} rules={weekRules} boostMatchId={myBoostId}
              />
              {startedMatches.map(renderMatch)}

              <div style={{ textAlign: 'center', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #bbb)', padding: '0.25rem' }}>
                🎯 מדויק | ✅ כיוון נכון | ❌ שגוי
              </div>
            </div>
          )}
        </div>
      )}

      {replayFor && <GoalReplay {...replayFor} onClose={() => setReplayFor(null)} />}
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

export default AllBetsViewer;
