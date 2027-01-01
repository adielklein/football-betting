import Avatar, { useAvatarMap } from '../Avatar';
import React, { useState, useEffect, useRef } from 'react';
import LiveTable from './LiveTable';
import { formatScore } from '../../services/liveNumbers';
import useReturnRefresh from '../../services/useReturnRefresh';
import { useFlip, reducedMotion } from '../../services/motion';
import { seenKey, readSeen, saveSeen, diffRanks } from '../../services/rankMemory';
import { getLeague } from '../../services/leagueStore';
import { SkeletonRows } from '../Skeleton';
import { placesFor, anyScored } from '../../services/ranking';
import { API_URL as API_BASE } from '../../config';
import { readResume, saveResume } from '../../services/resumeState';
import { Medal } from '../Motifs';
import { BoostTag } from './Boost';
import HallOfFame from './HallOfFame';

// השורה שלי: צבע ערכת הנושא, עם הדגשה עדינה מעליו
const ME_ROW_BG = 'linear-gradient(100deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 60%, rgba(0,0,0,0.12)), var(--theme-tile, #3b5bdb)';
// שורת McCannkey: גוון חום-בננה שקוף, כדי שיעבוד גם במצב כהה
const BOT_ROW_BG = 'rgba(201,164,106,0.16)';

// ▲2 / ▼1 ליד שחקן שזז בטבלה מאז הפעם הקודמת שראית אותה
function MoveTag({ move, fresh }) {
  const up = move > 0;
  return (
    <span aria-label={up ? `עלה ${move} מקומות` : `ירד ${-move} מקומות`} style={{
      display: 'inline-block', marginRight: '6px', padding: '0 5px', borderRadius: '8px', fontSize: 'var(--fs-xs)', fontWeight: 800,
      lineHeight: '18px', verticalAlign: 'middle', direction: 'ltr',
      color: up ? 'var(--good-fg, #1a6b35)' : 'var(--bad-fg, #a81f17)', background: up ? 'var(--good-bg, #e8f6ec)' : 'var(--bad-bg, #fdecec)',
      animation: fresh ? 'rankMoveIn .45s cubic-bezier(.2,1.6,.4,1) .1s both' : undefined
    }}>{up ? '▲' : '▼'}{Math.abs(move)}</span>
  );
}

// ניקוד שמתגלגל מהערך הקודם לחדש, כמו לוח תוצאות
function RollingScore({ from, to }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    if (reducedMotion()) { setV(to); return undefined; }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 900);
      setV(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to]);
  return formatScore(v);
}

function Leaderboard({ leaderboard, user, active = true }) {
  const [monthlyScores, setMonthlyScores] = useState([]);
  const [seasonalScores, setSeasonalScores] = useState([]);
  const [selectedWeekScores, setSelectedWeekScores] = useState([]);
  const [availableWeeks, setAvailableWeeks] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [selectedSeason, setSelectedSeason] = useState(null);
  const [initializedFromData, setInitializedFromData] = useState(false);
  const [selectedWeekId, setSelectedWeekId] = useState('');
  const [loading, setLoading] = useState(false);
  // תצוגת הטבלה (חודשית / עונתית / מחזור) חוזרת כמו שהייתה אחרי ש-iOS סגר
  // את האפליקציה ברקע (services/resumeState.js)
  const resumeUid = user?._id || user?.id;
  const [activeTab, setActiveTab] = useState(() => { const t = readResume(resumeUid)?.lbTab; return ['monthly', 'weekly', 'seasonal', 'general', 'hall'].includes(t) ? t : 'monthly'; });
  useEffect(() => { saveResume(resumeUid, { lbTab: activeTab }); }, [activeTab, resumeUid]);

  const API_URL = API_BASE;

  // הלשונית נשארת טעונה; חזרה אליה אחרי יותר מדקה מרעננת ברקע
  useReturnRefresh(active, () => {
    loadScoresData({ silent: true });
    if (selectedWeekId) loadWeekScores();
  });

  useEffect(() => {
    if (selectedMonth === null && selectedSeason === null) {
      // First load - initialize from data
      loadScoresData();
    } else if (selectedMonth !== null && selectedSeason !== null) {
      // החלפת חודש או עונה: הטבלה הקודמת נשארת על המסך עד שהחדשה מגיעה,
      // ואז השורות זזות למקומן החדש (useFlip) במקום ספינר וקפיצה
      loadScoresData({ silent: monthlyScores.length > 0 || seasonalScores.length > 0 });
    }
  }, [selectedMonth, selectedSeason]);

  useEffect(() => {
    if (selectedWeekId && availableWeeks.length > 0) {
      loadWeekScores();
    }
  }, [selectedWeekId]);

  const loadScoresData = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [scoresResponse, weeksResponse] = await Promise.all([
        fetch(`${API_URL}/scores/detailed`),
        fetch(`${API_URL}/weeks`)
      ]);

      let scoresData = [];
      let weeksData = [];

      if (scoresResponse.ok) scoresData = await scoresResponse.json();
      if (weeksResponse.ok) weeksData = await weeksResponse.json();

      // On first load, find the most recent active week and use its month/season as default
      if (!initializedFromData && weeksData.length > 0) {
        const sorted = [...weeksData].filter(w => w && w.active).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (sorted.length === 0) return;
        const latest = sorted[0];
        const latestMonth = latest.month || new Date(latest.createdAt).getMonth() + 1;
        const latestSeason = latest.season || '2025-26';
        setSelectedMonth(latestMonth);
        setSelectedSeason(latestSeason);
        setInitializedFromData(true);
        calculateMonthlyScores(scoresData, weeksData, latestMonth, latestSeason);
        calculateSeasonalScores(scoresData, weeksData, latestSeason);
        return;
      }

      calculateMonthlyScores(scoresData, weeksData);
      calculateSeasonalScores(scoresData, weeksData);
    } catch (error) {
      console.error('Error loading scores data:', error);
      setMonthlyScores([]);
      setSeasonalScores([]);
      setAvailableWeeks([]);
    } finally {
      setLoading(false);
    }
  };

  // מי שמשתתף החודש ועוד לא הימר אף פעם מקבל שורה עם 0. השרת מחזיר רשימה רק
  // לחודש הנוכחי, כדי שמי שהצטרף עכשיו לא יופיע בטבלאות של חודשים קודמים
  const participantsOf = (month, season) => fetch(`${API_URL}/scores/participants?month=${month}&season=${season}`)
    .then((r) => (r.ok ? r.json() : [])).then((l) => (Array.isArray(l) ? l : [])).catch(() => []);

  const calculateMonthlyScores = async (scoresData, weeksData, overrideMonth, overrideSeason) => {
    const useMonth = overrideMonth || selectedMonth;
    const useSeason = overrideSeason || selectedSeason;
    if (!useMonth || !useSeason) return;

    // Fetch excluded users for this month
    let excludedIds = [];
    try {
      const exclResponse = await fetch(`${API_URL}/exclusions?month=${useMonth}&season=${useSeason}`);
      if (exclResponse.ok) excludedIds = await exclResponse.json();
    } catch (e) { /* ignore */ }

    const monthWeeks = weeksData.filter(week => {
      if (!week || !week.active) return false;
      const weekMonth = week.month || new Date(week.createdAt).getMonth() + 1;
      const weekSeason = week.season || '2025-26';
      return weekMonth === useMonth && weekSeason === useSeason;
    });

    setAvailableWeeks(monthWeeks);

    if (monthWeeks.length > 0 && !selectedWeekId) {
      setSelectedWeekId(monthWeeks[monthWeeks.length - 1]._id);
    } else if (monthWeeks.length === 0) {
      setSelectedWeekId('');
      setSelectedWeekScores([]);
    }

    const monthWeekIds = monthWeeks.map(week => week._id);
    const userScores = {};

    scoresData.forEach(score => {
      if (!score.userId || score.userId.role === 'admin') return;
      const userId = score.userId._id;
      if (excludedIds.includes(userId)) return;
      const userName = score.userId.name;
      const weekId = score.weekId && score.weekId._id ? score.weekId._id : score.weekId;

      if (!userScores[userId]) {
        userScores[userId] = { userId, name: userName, monthlyScore: 0, totalScore: score.totalScore || 0, isBot: score.userId.role === 'bot' };
      }

      if (monthWeekIds.includes(weekId)) {
        userScores[userId].monthlyScore += score.weeklyScore || 0;
      }
    });

    for (const p of await participantsOf(useMonth, useSeason)) if (!userScores[p.userId]) userScores[p.userId] = { userId: p.userId, name: p.name, monthlyScore: 0, totalScore: 0, isBot: false };

    // סכום של נקודות שבריות - מעוגל, אחרת 1.6 + 1.8 מוצג כ-3.4000000000000004
    Object.values(userScores).forEach((u) => { u.monthlyScore = Math.round(u.monthlyScore * 10) / 10; });
    const monthlyArray = Object.values(userScores).sort((a, b) => b.monthlyScore - a.monthlyScore);
    setMonthlyScores(monthlyArray);
  };

  const calculateSeasonalScores = async (scoresData, weeksData, overrideSeason) => {
    const useSeason = overrideSeason || selectedSeason;
    if (!useSeason) return;

    // חריגים לעונה כולה - בניגוד לחודשי, כאן צריך את החריגים של כל חודש
    // בעונה יחד, כי כל שבוע שייך לחודש משלו
    let excludedByMonth = {};
    try {
      const exclResponse = await fetch(`${API_URL}/exclusions?season=${useSeason}`);
      if (exclResponse.ok) {
        const exclusions = await exclResponse.json();
        exclusions.forEach(e => {
          if (!excludedByMonth[e.month]) excludedByMonth[e.month] = new Set();
          excludedByMonth[e.month].add(e.userId);
        });
      }
    } catch (e) { /* ignore */ }

    const seasonWeeks = weeksData.filter(week => {
      if (!week || !week.active) return false;
      const weekSeason = week.season || '2025-26';
      return weekSeason === useSeason;
    });

    const weekMonthById = {};
    seasonWeeks.forEach(week => {
      weekMonthById[week._id] = week.month || new Date(week.createdAt).getMonth() + 1;
    });

    const userScores = {};

    scoresData.forEach(score => {
      if (!score.userId || score.userId.role === 'admin') return;
      const weekId = score.weekId && score.weekId._id ? score.weekId._id : score.weekId;
      if (!(weekId in weekMonthById)) return;

      const userId = score.userId._id;
      const weekMonth = weekMonthById[weekId];
      if (excludedByMonth[weekMonth] && excludedByMonth[weekMonth].has(userId)) return;

      if (!userScores[userId]) {
        userScores[userId] = { userId, name: score.userId.name, seasonalScore: 0, isBot: score.userId.role === 'bot' };
      }
      userScores[userId].seasonalScore += score.weeklyScore || 0;
    });

    const latest = [...seasonWeeks].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
    if (latest) for (const p of await participantsOf(weekMonthById[latest._id], useSeason)) if (!userScores[p.userId]) userScores[p.userId] = { userId: p.userId, name: p.name, seasonalScore: 0, isBot: false };

    Object.values(userScores).forEach((u) => { u.seasonalScore = Math.round(u.seasonalScore * 10) / 10; });
    const seasonalArray = Object.values(userScores).sort((a, b) => b.seasonalScore - a.seasonalScore);
    setSeasonalScores(seasonalArray);
  };

  const loadWeekScores = async () => {
    if (!selectedWeekId) { setSelectedWeekScores([]); return; }

    try {
      // Fetch exclusions for current month/season
      let excludedIds = [];
      if (selectedMonth && selectedSeason) {
        try {
          const exclResponse = await fetch(`${API_URL}/exclusions?month=${selectedMonth}&season=${selectedSeason}`);
          if (exclResponse.ok) excludedIds = await exclResponse.json();
        } catch (e) { /* ignore */ }
      }

      const betsResponse = await fetch(`${API_URL}/bets/week/${selectedWeekId}`);
      if (!betsResponse.ok) { setSelectedWeekScores([]); return; }

      const betsData = await betsResponse.json();
      // כמה כל שחקן הרוויח מהבוסט (כלל ליגה): הנקודות פחות מה שהיה מקבל בלי הכפל
      const mult = await fetch(`${API_URL}/bets/rules/${selectedWeekId}`).then((r) => (r.ok ? r.json() : null)).then((d) => d?.rules?.boost?.multiplier || 0).catch(() => 0);
      const weekScores = {};

      betsData.forEach(bet => {
        if (!bet.userId || bet.userId.role === 'admin') return;
        const userId = bet.userId._id;
        if (excludedIds.includes(userId)) return;
        if (!weekScores[userId]) { weekScores[userId] = { name: bet.userId.name, score: 0, isBot: bet.userId.role === 'bot' }; }
        weekScores[userId].score += bet.points || 0;
        if (mult && bet.boost && bet.points > 0) weekScores[userId].boostGain = Math.round(((weekScores[userId].boostGain || 0) + bet.points - bet.points / mult) * 10) / 10;
      });

      if (selectedMonth && selectedSeason) for (const p of await participantsOf(selectedMonth, selectedSeason)) if (!weekScores[p.userId]) weekScores[p.userId] = { name: p.name, score: 0, isBot: false };
      setSelectedWeekScores(Object.values(weekScores).sort((a, b) => b.score - a.score));
    } catch (error) {
      console.error('Error loading week scores:', error);
      setSelectedWeekScores([]);
    }
  };

  const months = [
    { value: 1, label: 'ינואר' }, { value: 2, label: 'פברואר' }, { value: 3, label: 'מרץ' },
    { value: 4, label: 'אפריל' }, { value: 5, label: 'מאי' }, { value: 6, label: 'יוני' },
    { value: 7, label: 'יולי' }, { value: 8, label: 'אוגוסט' }, { value: 9, label: 'ספטמבר' },
    { value: 10, label: 'אוקטובר' }, { value: 11, label: 'נובמבר' }, { value: 12, label: 'דצמבר' }
  ];

  const seasons = [
    { value: '2025-26', label: 'עונת 2025-26' },
    { value: '2026-27', label: 'עונת 2026-27' }
  ];

  // הבסיס שהטבלה החיה מוסיפה עליו: הדירוג של הלשונית שנבחרה, כפי שהוא
  // מוצג מתחתיה. בלשונית "שבועי" אין בסיס - שם הטבלה החיה בונה את השבוע
  // בעצמה מהשרת, וזו בדיוק אותה טבלה
  const liveScope = () => {
    if (activeTab === 'weekly') return null;

    if (activeTab === 'monthly') {
      return {
        label: `דירוג ${months.find((m) => m.value === selectedMonth)?.label || 'החודש'}`,
        chip: 'חודשי',
        base: monthlyScores.filter((p) => !p.isBot).map((p) => ({ userId: p.userId, name: p.name, score: p.monthlyScore }))
      };
    }

    if (activeTab === 'seasonal') {
      return {
        label: `הדירוג העונתי (${seasons.find((x) => x.value === selectedSeason)?.label || ''})`,
        chip: 'עונתי',
        base: seasonalScores.filter((p) => !p.isBot).map((p) => ({ userId: p.userId, name: p.name, score: p.seasonalScore }))
      };
    }

    return {
      label: 'הדירוג הכללי',
      chip: 'כללי',
      base: leaderboard.filter((e) => e.user.role !== 'bot').map((e) => ({ userId: e.user._id, name: e.user.name, score: e.totalScore }))
    };
  };

  const getRankStyle = (index) => {
    // הרקע והטקסט מגיעים כזוג. הצבעים נושאים משמעות ולכן נשארים
    // זהב/כסף/ארד, אבל הגוון מתהפך יחד עם מצב התצוגה.
    if (index === 0) return { icon: '🥇', bg: 'var(--gold-bg, #fff4c2)', fg: 'var(--gold-fg, #6b5200)', border: '#ffd54f', shadow: '0 2px 8px rgba(255,193,7,0.2)' };
    if (index === 1) return { icon: '🥈', bg: 'var(--silver-bg, #ececec)', fg: 'var(--silver-fg, #484848)', border: '#bdbdbd', shadow: '0 2px 8px rgba(0,0,0,0.08)' };
    if (index === 2) return { icon: '🥉', bg: 'var(--bronze-bg, #ffe0b2)', fg: 'var(--bronze-fg, #7a4512)', border: '#ffb74d', shadow: '0 2px 8px rgba(255,152,0,0.15)' };
    return { icon: null, bg: 'transparent', border: 'transparent', shadow: 'none' };
  };

  // מקום לפי ניקוד (תיקו חולק מקום), ומדליות רק כשמישהו כבר צבר נקודות
  // McCannkey 🐒 (שחקן ממוחשב) מופיע בין השחקנים לפי הניקוד, אבל בלי מקום:
  // המקומות והמדליות נספרים רק על שחקנים אמיתיים. place = null מסמן אותו
  const isBotRow = (p) => Boolean(p.isBot || p.user?.role === 'bot');
  const rankedRows = (list, scoreOf) => {
    const humans = list.filter((p) => !isBotRow(p));
    const scores = humans.map(scoreOf);
    const places = placesFor(scores);
    const scored = anyScored(scores);
    let k = 0;
    return list.map((player, index) => (isBotRow(player)
      ? { player, index, place: null, scored }
      : { player, index, place: places[k++], scored }));
  };

  // ── מה השתנה מאז הפעם הקודמת שראיתי את הטבלה (services/rankMemory.js) ──
  // בכניסה, אם הדירוג השתנה: לרגע מוצג הסדר הקודם עם הניקוד הקודם, ואז
  // השורות מחליקות למקומות החדשים (useFlip), ליד מי שזז מופיע ▲/▼ והנקודות
  // מתגלגלות לערך החדש. ההשוואה נעשית כבר ברינדור, כדי שהציור הראשון יהיה
  // הסדר הקודם - אחרת הטבלה הייתה קופצת לסדר החדש, חוזרת, וזזה שוב
  const uid = user?.id || user?._id;
  const current = activeTab === 'monthly'
    ? { scope: `m:${selectedSeason}:${selectedMonth}`, list: monthlyScores, scoreOf: (p) => p.monthlyScore, nameOf: (p) => p.name }
    : activeTab === 'weekly'
      ? { scope: `w:${selectedWeekId}`, list: selectedWeekId ? selectedWeekScores : [], scoreOf: (p) => p.score, nameOf: (p) => p.name }
      : activeTab === 'seasonal'
        ? { scope: `s:${selectedSeason}`, list: seasonalScores, scoreOf: (p) => p.seasonalScore, nameOf: (p) => p.name }
        : activeTab === 'hall'
          ? { scope: 'h', list: [], scoreOf: () => 0, nameOf: () => '' }
          : { scope: 'g', list: leaderboard, scoreOf: (e) => e.totalScore, nameOf: (e) => e.user?.name };
  const currentRows = rankedRows(current.list || [], current.scoreOf)
    .map(({ player, place, scored }) => ({ name: current.nameOf(player), place: scored ? place : null, score: Number(current.scoreOf(player)) || 0 }));
  const rowsSig = currentRows.map((r) => `${r.name}|${r.place}|${r.score}`).join(';');
  const changeKey = uid ? seenKey(uid, getLeague(), current.scope) : null;
  const changes = useRef({}); // מפתח -> { sig, moves, order, fresh }
  const pendingSeen = useRef(null);
  const [, redraw] = useState(0);
  let change = null;
  if (changeKey && !loading && currentRows.length > 0) {
    change = changes.current[changeKey];
    if (!change || change.sig !== rowsSig) {
      const seen = readSeen(changeKey);
      const d = seen ? diffRanks(seen, currentRows) : null;
      change = d && d.changed
        ? { sig: rowsSig, moves: d.moves, order: reducedMotion() ? null : d.order, fresh: true }
        // בלי שינוי חדש: החצים מהפעם הקודמת בביקור הזה נשארים, בלי לנגן שוב
        : { sig: rowsSig, moves: change?.moves || {}, order: null, fresh: false };
      changes.current[changeKey] = change;
      pendingSeen.current = { key: changeKey, rows: currentRows };
    }
  }
  useEffect(() => {
    if (pendingSeen.current) { saveSeen(pendingSeen.current.key, pendingSeen.current.rows); pendingSeen.current = null; }
    const c = changeKey && changes.current[changeKey];
    if (!c || !c.order) return undefined;
    // התנועה מתחילה רק כשרואים אותה: הטבלה מוצגת, מסך הטעינה נעלם והאפליקציה
    // בחזית. אחרת (פתיחה ישר על הטבלה) היא הייתה מתנגנת מתחת למסך הטעינה
    let t, iv;
    const visible = () => active && !document.getElementById('boot') && document.visibilityState === 'visible';
    const go = () => { t = setTimeout(() => { c.order = null; redraw((n) => n + 1); }, 650); };
    if (visible()) go(); else iv = setInterval(() => { if (visible()) { clearInterval(iv); go(); } }, 150);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [changeKey, rowsSig, loading, active]);
  const replaying = !!change?.order;
  // בזמן ההצגה החוזרת: הסדר, המקום והניקוד הקודמים
  const replayRows = (ranked, nameOf) => {
    if (!replaying) return ranked;
    const pos = new Map(change.order.map((n, i) => [n, i]));
    return [...ranked]
      .sort((a, b) => (pos.get(nameOf(a.player)) ?? 1e9) - (pos.get(nameOf(b.player)) ?? 1e9))
      .map((r, i) => {
        const m = change.moves[nameOf(r.player)];
        return { ...r, index: i, place: m && m.place != null ? m.place : r.place, old: m ? m.from : undefined };
      });
  };

  // רשימות שהשורות בהן זזות בתנועה כשהסדר משתנה
  const monthlyListRef = useRef(null);
  const weeklyListRef = useRef(null);
  const avatarMap = useAvatarMap();
  const seasonalListRef = useRef(null);
  const generalListRef = useRef(null);
  useFlip(monthlyListRef, [monthlyScores, activeTab, replaying]);
  useFlip(weeklyListRef, [selectedWeekScores, activeTab, replaying]);
  useFlip(seasonalListRef, [seasonalScores, activeTab, replaying]);
  useFlip(generalListRef, [leaderboard, activeTab, replaying]);
  // הבזק על המקום הראשון: מתחיל מחדש בכל פעם שמחליפים מה מוצג
  const shineToken = `${activeTab}-${selectedMonth}-${selectedSeason}-${selectedWeekId}`;

  const renderPlayerRow = (player, index, scoreKey, isMe, animDelay, place = index + 1, scored = true, old) => {
    const bot = place === null;
    const moved = !replaying && change ? change.moves[player.name] : null;
    const rawScore = Number(player[scoreKey] !== undefined ? player[scoreKey] : player.score) || 0;
    const rank = scored && !bot ? getRankStyle(place - 1) : getRankStyle(-1);
    const isTop3 = !bot && scored && place <= 3;
    const score = formatScore(player[scoreKey] !== undefined ? player[scoreKey] : player.score);

    // לשורה עם רקע משלה יש גם טקסט משלה. שורה רגילה יורשת את הרגיל.
    // השורה שלי: פס בצבע ערכת הנושא, כדי שכל שחקן ימצא את עצמו מיד. הצבע
    // והטקסט שעליו נבחרים ב-themes.js (‎--theme-tile‎ / ‎--theme-tile-fg‎)
    const rowFg = isMe ? 'var(--theme-tile-fg, #fff)' : (isTop3 ? rank.fg : 'var(--text, #333)');

    return (
      <div key={player.name} data-flip-key={player.name} data-me-row={isMe ? '' : undefined} style={{
        position: 'relative',
        // מי שעלה עובר מעל האחרים בזמן שהוא מטפס, ולא מתחתם
        zIndex: moved && moved.move > 0 ? 2 : undefined,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: isTop3 ? '0.6rem 0.65rem' : '0.45rem 0.6rem',
        // מאפיין רקע אחד בלבד. שילוב של background עם backgroundColor נשבר:
        // כש-React מעדכן את השורה הוא מנקה את background, וזה מוחק גם את
        // הצבע - השורה שלי יצאה לבנה עם טקסט לבן, ונראתה ריקה
        background: isMe ? ME_ROW_BG : bot ? BOT_ROW_BG : (isTop3 ? rank.bg : (index % 2 === 0 ? 'var(--surface-2, #fafafa)' : 'var(--surface, #fff)')),
        borderRadius: isTop3 ? '12px' : '8px',
        border: isMe ? '1px solid rgba(0,0,0,0.1)' : bot ? '1px dashed var(--bot-border, #c9a46a)' : (isTop3 ? `1px solid ${rank.border}` : '1px solid #f0f0f0'),
        boxShadow: isMe ? '0 3px 12px rgba(0,0,0,0.18)' : rank.shadow,
        // אחרי ההצגה החוזרת לא מנגנים שוב את הכניסה: ההשהיה שלה תלויה במקום
        // בשורה, ושינוי שלה היה מעלים את השורות לרגע באמצע התנועה
        animation: change?.fresh && !replaying ? 'none' : `slideUp 0.25s ease ${animDelay}s both`,
        transition: 'all 0.2s ease'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
          <span style={{
            fontSize: isTop3 ? 'var(--fs-lg)' : 'var(--fs-sm)',
            fontWeight: '800',
            minWidth: '28px',
            textAlign: 'center',
            color: (!isTop3 && !isMe) ? 'var(--text-4, #bbb)' : rowFg
          }}>
            {bot ? <span role="img" aria-label="שחקן ממוחשב">🐒</span> : isTop3 ? <Medal place={place} /> : (scored ? place : '–')}
          </span>
          <Avatar id={avatarMap.byId.get(String(player.userId || player._id || '')) || avatarMap.byName.get(player.name) || (bot ? 'monkey' : undefined)} name={player.name} size={isTop3 ? 36 : 32} crest />
          <span style={{
            fontWeight: isMe ? '700' : '500',
            fontSize: 'var(--fs-sm)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: rowFg
          }}>
            {player.name}
            {bot && (
              <span style={{ opacity: 0.7, fontSize: 'var(--fs-xs)', marginRight: '4px', fontWeight: 600 }}> · לפי התחזית, בלי מקום</span>
            )}
            {isMe && (
              <span style={{ color: rowFg, opacity: 0.75, fontSize: 'var(--fs-xs)', marginRight: '3px', fontWeight: '600' }}> (אני)</span>
            )}
            {player.boostGain > 0 && <BoostTag gain={player.boostGain} />}
            {moved && moved.move !== 0 && <MoveTag move={moved.move} fresh={change.fresh} />}
          </span>
        </div>
        <span style={{
          fontWeight: '800',
          fontSize: isTop3 ? 'var(--fs-lg)' : 'var(--fs-md)',
          color: rowFg,
          flexShrink: 0,
          background: isMe ? 'rgba(255,255,255,0.2)' : bot ? 'var(--overlay, rgba(255,255,255,0.6))' : (isTop3 ? 'var(--overlay, rgba(255,255,255,0.72))' : 'var(--surface-3, #f5f5f5)'),
          padding: '2px 12px',
          borderRadius: '10px',
          minWidth: '40px',
          textAlign: 'center'
        }}>
          {old !== undefined ? formatScore(old)
            : moved && change.fresh && moved.from !== rawScore ? <RollingScore from={moved.from} to={rawScore} /> : score}
        </span>
        {!bot && scored && place === 1 && <span key={shineToken} className="row-shine" aria-hidden="true" />}
      </div>
    );
  };

  const tabs = [
    { key: 'monthly', label: 'חודשי', icon: '🏅' },
    { key: 'weekly', label: 'שבועי', icon: '📊' },
    { key: 'seasonal', label: 'עונתי', icon: '📅' },
    { key: 'general', label: 'כללי', icon: '🏆' },
    { key: 'hall', label: 'היכל', icon: '🏛️' }
  ];

  return (
    // רווח מתחת לכותרת, כמו בשאר המסכים
    <div style={{ paddingTop: '0.75rem' }}>
      {/* הטבלה החיה מציגה את עצמה רק כשבאמת יש משחק שמתנהל, ולכן היא
          יושבת מעל הכל - ברגע שהיא מופיעה היא הדבר שרוצים לראות. */}
      {activeTab !== 'hall' && <LiveTable weekId={selectedWeekId} meUserId={user?.id || user?._id} scope={liveScope()} />}

      {/* Tab bar */}
      <div data-tour="lb-tabs" style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${tabs.length}, 1fr)`,
        gap: '3px',
        marginBottom: '0.75rem',
        padding: '3px',
        backgroundColor: 'var(--surface-3, #f0f2f5)',
        borderRadius: '14px',
        boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.06)'
      }}>
        {tabs.map(tab => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              data-tour={`lb-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
              style={{
                padding: '0.5rem 0.2rem',
                border: 'none',
                borderRadius: '11px',
                backgroundColor: isActive ? 'var(--surface, #fff)' : 'transparent',
                color: isActive ? 'var(--theme-primary-text, #007bff)' : 'var(--text-3, #888)',
                fontWeight: isActive ? '700' : '500',
                fontSize: 'var(--fs-sm)',
                cursor: 'pointer',
                transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                WebkitAppearance: 'none',
                touchAction: 'manipulation',
                boxShadow: isActive ? '0 2px 8px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)' : 'none',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '2px',
                lineHeight: 1.2
              }}
            >
              <span style={{ fontSize: 'var(--fs-md)', lineHeight: 1 }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* סינון עונה + חודש - מוצג בטאבים חודשי ושבועי */}
      {(activeTab === 'monthly' || activeTab === 'weekly') && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.5rem',
          marginBottom: '0.75rem'
        }}>
          <select
            value={selectedSeason}
            onChange={(e) => setSelectedSeason(e.target.value)}
            className="input"
            style={{ width: '100%', fontSize: 'var(--fs-sm)', padding: '0.45rem', borderRadius: '10px' }}
          >
            {seasons.map(season => (
              <option key={season.value} value={season.value}>{season.label}</option>
            ))}
          </select>
          <select
            value={selectedMonth}
            onChange={(e) => { setSelectedMonth(parseInt(e.target.value)); setSelectedWeekId(''); }}
            className="input"
            style={{ width: '100%', fontSize: 'var(--fs-sm)', padding: '0.45rem', borderRadius: '10px' }}
          >
            {months.map(month => (
              <option key={month.value} value={month.value}>{month.label}</option>
            ))}
          </select>
        </div>
      )}

      {/* סינון עונה - מוצג בטאב עונתי */}
      {activeTab === 'seasonal' && (
        <div style={{ marginBottom: '0.75rem' }}>
          <select
            value={selectedSeason}
            onChange={(e) => setSelectedSeason(e.target.value)}
            className="input"
            style={{ width: '100%', fontSize: 'var(--fs-sm)', padding: '0.45rem', borderRadius: '10px' }}
          >
            {seasons.map(season => (
              <option key={season.value} value={season.value}>{season.label}</option>
            ))}
          </select>
        </div>
      )}

      {activeTab === 'hall' && <HallOfFame user={user} />}
      {loading && activeTab !== 'hall' && <SkeletonRows rows={8} label="טוען טבלה..." />}

      {/* בזמן הטעינה הראשונה השלד מחליף את הכרטיס, ולא יושב מעל כרטיס ריק */}
      <div style={{ animation: 'scaleIn 0.2s ease', display: loading ? 'none' : undefined }}>
        {/* דירוג חודשי */}
        {activeTab === 'monthly' && (
          <div className="card">
            <h2 style={{ fontSize: 'var(--fs-md)', margin: '0 0 0.5rem 0', fontWeight: '700' }}>
              🏅 דירוג {months.find(m => m.value === selectedMonth)?.label}
            </h2>
            {!loading && monthlyScores.length > 0 && (
              <div ref={monthlyListRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                {replayRows(rankedRows(monthlyScores, (p) => p.monthlyScore), (p) => p.name).map(({ player, index, place, scored, old }) =>
                  renderPlayerRow(player, index, 'monthlyScore', player.name === user.name, index * 0.04, place, scored, old)
                )}
              </div>
            )}
            {monthlyScores.length === 0 && !loading && (
              <div style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1.5rem', fontSize: 'var(--fs-sm)' }}>
                אין נתונים לחודש {months.find(m => m.value === selectedMonth)?.label}
              </div>
            )}
          </div>
        )}

        {/* פירוט שבוע */}
        {activeTab === 'weekly' && (
          <div className="card">
            {availableWeeks.length > 0 ? (
              <>
                <div style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  marginBottom: '0.5rem', gap: '0.5rem'
                }}>
                  <h2 style={{ fontSize: 'var(--fs-md)', margin: 0, flexShrink: 0, fontWeight: '700' }}>📊 פירוט שבוע</h2>
                  <select
                    value={selectedWeekId}
                    onChange={(e) => setSelectedWeekId(e.target.value)}
                    className="input"
                    style={{ fontSize: 'var(--fs-sm)', padding: '0.35rem', maxWidth: '55%', borderRadius: '10px' }}
                  >
                    {availableWeeks.map(week => (
                      <option key={week._id} value={week._id}>{week.name}</option>
                    ))}
                  </select>
                </div>

                {selectedWeekId && selectedWeekScores.length > 0 && (
                  <div ref={weeklyListRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    {replayRows(rankedRows(selectedWeekScores, (p) => p.score), (p) => p.name).map(({ player, index, place, scored, old }) =>
                      renderPlayerRow(player, index, 'score', player.name === user.name, index * 0.03, place, scored, old)
                    )}
                  </div>
                )}
                {selectedWeekScores.length === 0 && selectedWeekId && (
                  <div style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '0.75rem', fontSize: 'var(--fs-sm)' }}>
                    אין נתוני ניקוד לשבוע זה
                  </div>
                )}
              </>
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1.5rem', fontSize: 'var(--fs-sm)' }}>
                אין שבועות בחודש {months.find(m => m.value === selectedMonth)?.label}
              </div>
            )}
          </div>
        )}

        {/* דירוג עונתי */}
        {activeTab === 'seasonal' && (
          <div className="card">
            <h2 style={{ fontSize: 'var(--fs-md)', margin: '0 0 0.5rem 0', fontWeight: '700' }}>
              📅 דירוג עונתי - {seasons.find(s => s.value === selectedSeason)?.label}
            </h2>
            {!loading && seasonalScores.length > 0 && (
              <div ref={seasonalListRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                {replayRows(rankedRows(seasonalScores, (p) => p.seasonalScore), (p) => p.name).map(({ player, index, place, scored, old }) =>
                  renderPlayerRow(player, index, 'seasonalScore', player.name === user.name, index * 0.04, place, scored, old)
                )}
              </div>
            )}
            {seasonalScores.length === 0 && !loading && (
              <div style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1.5rem', fontSize: 'var(--fs-sm)' }}>
                אין נתונים לעונה {seasons.find(s => s.value === selectedSeason)?.label}
              </div>
            )}
          </div>
        )}

        {/* דירוג כללי */}
        {activeTab === 'general' && (
          <div className="card">
            <h2 style={{ fontSize: 'var(--fs-md)', margin: '0 0 0.5rem 0', fontWeight: '700' }}>
              🏆 דירוג כללי (כל הזמנים)
            </h2>
            {leaderboard.length > 0 ? (
              <div ref={generalListRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                {replayRows(rankedRows(leaderboard, (e) => e.totalScore), (e) => e.user?.name).map(({ player: entry, index, place, scored, old }) =>
                  renderPlayerRow(
                    { name: entry.user.name, score: entry.totalScore },
                    index, 'score', entry.user._id === user.id, index * 0.04, place, scored, old
                  )
                )}
              </div>
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-4, #999)', padding: '1.5rem', fontSize: 'var(--fs-sm)' }}>
                אין נתוני דירוג עדיין
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default Leaderboard;
