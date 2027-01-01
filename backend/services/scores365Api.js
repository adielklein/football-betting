// 365scores - חברה ישראלית, מחזירים שמות בעברית, כוללים את כל ליגות ישראל
const providerHealth = require('./providerHealth');
const { predictMatch } = require('./matchPredictor');
const { classify, learnCompetition, isKnockout, withLeg, regulationScore } = require('./extraTime');

const API_BASE = 'https://webws.365scores.com/web';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const cache = new Map();

// חלון הנתונים של משחק נשמר גם במסד (services/persistedCache.js): השרת נרדם
// ומתאתחל, ובלי זה כל פתיחה אחרי שינה חיכתה שוב לשליפה מלאה מ-365
const { createPersistedCache } = require('./persistedCache');
const persisted = createPersistedCache();

const isConfigured = () => true;

const cacheGet = (key) => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.value;
};

const cacheSet = (key, value) => {
  cache.set(key, { value, savedAt: Date.now() });
};

// תקלה חולפת בצד של 365 (שער שלא ענה בזמן, ניתוק) - ניסיון אחד נוסף אחרי
// הפסקה קצרה. 504 בודד מ-365 קורה, ובלי זה הוא הפיל חלק מחלון הנתונים
const TRANSIENT_STATUS = new Set([502, 503, 504]);
const RETRY_DELAY_MS = 600;

const apiGet = async (path) => {
  try {
    return await apiGetOnce(path);
  } catch (err) {
    const transient = err.code === 'NETWORK' || TRANSIENT_STATUS.has(err.status);
    if (!transient) throw err;
    console.warn(`🔁 [365] ${err.status || 'ניתוק'} - ניסיון נוסף: ${path.slice(0, 120)}`);
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    return apiGetOnce(path);
  }
};

const apiGetOnce = async (path) => {
  const url = `${API_BASE}${path}`;
  const started = Date.now();
  console.log(`📡 [365] GET ${url}`);
  let res;
  try {
    res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json',
        'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8',
        'Referer': 'https://www.365scores.com/'
      }
    });
  } catch (err) {
    providerHealth.record('365 ייבוא ונתונים', { ok: false, message: `אין חיבור: ${err.message}`, path, ms: Date.now() - started });
    err.code = 'NETWORK';
    throw err;
  }
  console.log(`📡 [365] status=${res.status}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`365scores error ${res.status}: ${text.slice(0, 200)}`);
    err.code = 'API_ERROR';
    err.status = res.status;
    providerHealth.record('365 ייבוא ונתונים', { ok: false, status: res.status, message: err.message, path, ms: Date.now() - started });
    throw err;
  }
  providerHealth.record('365 ייבוא ונתונים', { ok: true, status: res.status, path, ms: Date.now() - started });
  return res.json();
};

// 365 מצפים ל-DD/MM/YYYY בפרמטרי הטווח, ואנחנו עובדים ב-YYYY-MM-DD
const toApiDate = (ymd) => {
  const [y, m, d] = String(ymd || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : '';
};

// סמל הקבוצה לפי competitor.id
const competitorImg = (id) =>
  id ? `https://imagecache.365scores.com/image/upload/f_png,w_64,h_64,c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v9/Competitors/${id}` : null;

const fetchUpcomingFixtures = async ({ scores365CompetitionId, fromDate, toDate, refresh = false, includePast = false }) => {
  if (!scores365CompetitionId) throw new Error('scores365CompetitionId is required');

  const cacheKey = `365_${scores365CompetitionId}_${fromDate}_${toDate}_${includePast ? 'all' : 'fut'}`;
  if (!refresh) {
    const hit = cacheGet(cacheKey);
    if (hit) return hit;
  }

  // כמה נתיבים, לפי הסדר, עד שאחד מחזיר משחקים.
  //
  // /games/fixtures/ עבד עד שיום אחד החזיר 404 - והייבוא הפסיק למשוך
  // כל משחק, מכל הליגות. לספק הזה אין תיעוד ואין הבטחה, ולכן נתיב יחיד
  // הוא נקודת כשל יחידה. הראשון ברשימה הוא זה שאתר 365 עצמו מבקש ללוח
  // המשחקים שלו, והוא גם היחיד שמקבל טווח תאריכים כפרמטר - כך שהוא פותר
  // גם את המשחקים שנחתכו מעמוד ברירת המחדל.
  const base = `appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&competitions=${scores365CompetitionId}`;
  const start = toApiDate(fromDate);
  const end = toApiDate(toDate);
  const range = start && end ? `&startDate=${start}&endDate=${end}` : '';

  const byId = new Map();
  const collect = (games) => {
    for (const game of games) {
      if (game && game.id != null) byId.set(game.id, game);
    }
  };

  // reached = לפחות נתיב אחד ענה כמו שצריך. בלעדיו אי אפשר להבדיל בין
  // "אין משחקים בטווח" לבין "אף נתיב לא עבד", וזה ההבדל שעלה שעות
  let reached = false;
  let firstError = null;

  // הנתיב של לוח המשחקים אינו מכבד את מסנן התחרות: הוא החזיר 814 משחקים
  // מכל העולם, כולל נבחרות עד גיל 23 באסיה, על בקשה לליגת האומות. לכן
  // הסינון נעשה כאן, לפי מזהה התחרות שעל המשחק עצמו.
  //
  // משחק בלי מזהה תחרות נשמר: יש נתיבים שכבר מסוננים ואינם טורחים
  // לציין אותו, ועדיף לא לאבד משחק מאשר לסנן בעיוורון
  const wanted = Number(scores365CompetitionId);
  const inCompetition = (g) => {
    const id = g?.competitionId ?? g?.competition?.id;
    return id == null || Number(id) === wanted;
  };

  const tryPath = async (path) => {
    try {
      const json = await apiGet(path);
      reached = true;
      const all = Array.isArray(json?.games) ? json.games : [];
      const games = all.filter(inCompetition);
      if (all.length !== games.length) {
        console.log(`🔎 [365] ${all.length} משחקים חזרו, ${games.length} בתחרות ${wanted}`);
      }
      collect(games);
      return games.length;
    } catch (err) {
      firstError = firstError || err;
      console.warn(`⚠️ [365] ${path.split('?')[0]} נכשל: ${err.message}`);
      return -1;
    }
  };

  // שניים בלבד: זה שאתר 365 משתמש בו, וזה שעבד כאן עד ה-404. הנתיב
  // הישן נשלח בלי טווח - כך הוא תמיד נשלח, וזה מה שידוע שעבד. צירוף
  // של נתיב ישן עם פרמטרים שמעולם לא ראיתי אותו מקבל הוא ניחוש, ולא
  // גיבוי
  const attempts = [];
  if (range) attempts.push({ coversPast: true, path: `/games/allscores/?${base}${range}` });
  attempts.push({ coversPast: false, path: `/games/fixtures/?${base}` });

  let covered = false;
  for (const attempt of attempts) {
    if (await tryPath(attempt.path) > 0) {
      covered = attempt.coversPast;
      break;
    }
  }

  // תוצאות עבר, אלא אם הנתיב שהצליח כולל אותן ממילא
  if (includePast && !covered) {
    await tryPath(`/games/results/?${base}`);
  }

  const games = [...byId.values()];
  console.log(`⚽ [365] got ${games.length} games for competition ${scores365CompetitionId} (includePast=${includePast})`);

  // נזרק רק כששום נתיב לא ענה. נתיב שענה ואין בו משחקים הוא תשובה
  // לגיטימית - שבוע בלי משחקים - ולא תקלה
  if (games.length === 0 && !reached && firstError) throw firstError;

  const fromTs = new Date(fromDate + 'T00:00:00Z').getTime();
  const toTs = new Date(toDate + 'T23:59:59Z').getTime();

  const fixtures = games
    .map((g) => {
      const ts = new Date(g.startTime).getTime();
      if (!ts || ts < fromTs || ts > toTs) return null;
      return {
        apiId: `365_${g.id}`,
        kickoffIso: new Date(ts).toISOString(),
        statusShort: g.statusText || g.statusGroup || null,
        // competitionDisplayName, ולא competition.name: אובייקט המשחק
        // ברשימות אינו נושא אובייקט תחרות מקונן כלל, ולכן השדה הזה היה
        // null תמיד - וזה מה שהשאיר את מסך הבדיקה בלי שם התחרות
        leagueName: g.competitionDisplayName || g.competition?.name || null,
        // שלב וסיבוב, כפי שהספק קורא להם: "מחזור 5", "שלב הבתים"
        // 365 מחזירים לפעמים "מחזור" בלי המספר, והמספר עצמו ב-roundNum
        // בשלבי הנוקאאוט אין מספר מחזור - השלב עצמו ("שמינית גמר") הוא המחזור
        round: (g.roundName && !/\d/.test(g.roundName)
          ? (g.roundNum != null ? `${g.roundName} ${g.roundNum}` : (g.stageName || g.roundName))
          : g.roundName) || g.groupName || null,
        stage: g.stageName || null,
        // 1 = משחק ראשון, 2 = גומלין (null כשאין שני משחקים)
        leg: g.legNum != null ? Number(g.legNum) : null,
        // האם לספק יש בכלל יחסים למשחק הזה. חוסך פנייה נפרדת למשחק
        // שאין עליו מה להביא
        hasOdds: g.hasBets !== false,
        // 365scores מחזירים שמות בעברית כי langId=2. ה-He שדה ישתמש בו ישירות.
        team1En: g.homeCompetitor?.name || 'Unknown',
        team1He: g.homeCompetitor?.name || null,
        team1LogoUrl: competitorImg(g.homeCompetitor?.id),
        // מזהה הקבוצה אצל 365. זהות יציבה שלא תלויה באיות השם, ולכן שווה
        // לשמור אותה על המשחק ולא רק את הסמל שנגזר ממנה
        team1ExternalId: g.homeCompetitor?.id != null ? String(g.homeCompetitor.id) : null,
        team2En: g.awayCompetitor?.name || 'Unknown',
        team2He: g.awayCompetitor?.name || null,
        team2LogoUrl: competitorImg(g.awayCompetitor?.id),
        team2ExternalId: g.awayCompetitor?.id != null ? String(g.awayCompetitor.id) : null,
        // צבעי החולצות, לתצוגת חולצה מאחורי הסמל
        ...(() => {
          const { homeColor, awayColor } = pickKitColors(g.homeCompetitor, g.awayCompetitor);
          return { team1Color: homeColor, team2Color: awayColor };
        })()
      };
    })
    .filter(Boolean);

  console.log(`⚽ [365] ${fixtures.length} games in window`);
  // תשובה ריקה אינה נשמרת: כשהספק נכשל או חוסם, התוצאה נראית בדיוק כמו
  // "אין משחקים" - ושמירה שלה לשש שעות הופכת תקלה רגעית לתקלה שנמשכת
  // גם אחרי שהיא נפתרה
  if (fixtures.length > 0) cacheSet(cacheKey, fixtures);
  return fixtures;
};

// יחסי 1X2 מתוך אובייקט המשחק של 365: { homeWin, draw, awayWin } או null
const parseOdds = (game) => {
  const lines = game?.bestOdds || [];

  // מחפשים את קו ה"תוצאת סיום" (1X2, lineTypeId=1); מעדיפים את ווינר (bookmakerId=1)
  const fullTimeLines = lines.filter((l) => l.lineTypeId === 1 && Array.isArray(l.options));
  const line =
    fullTimeLines.find((l) => l.bookmakerId === 1 || l.bookmaker?.name === 'ווינר') ||
    fullTimeLines[0];
  if (!line) return null;

  const round = (v) => (Number.isFinite(v) && v >= 1 ? Math.round(v * 10) / 10 : undefined);
  const result = {};
  for (const opt of line.options) {
    const rate = opt.rate?.decimal;
    if (opt.name === '1') result.homeWin = round(rate);
    else if (opt.name === 'X') result.draw = round(rate);
    else if (opt.name === '2') result.awayWin = round(rate);
  }
  return result.homeWin || result.draw || result.awayWin ? result : null;
};

// יחסי ווינר (Winner) למשחק עתידי - מקבל apiId בפורמט "365_12345"
// מחזיר { homeWin, draw, awayWin } מעוגל לעשירית, או null אם אין יחסים
const fetchOddsForFixture = async (externalId, refresh = false) => {
  if (!externalId) return null;
  const id = externalId.startsWith('365_') ? externalId.slice(4) : externalId;
  const cacheKey = `365_odds_${id}`;
  if (!refresh) {
    const hit = cacheGet(cacheKey);
    if (hit !== null) return hit;
  }
  try {
    const json = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
    const game = json.game;
    const parsed = parseOdds(game);
    cacheSet(cacheKey, parsed);
    return parsed;
  } catch (err) {
    console.warn(`⚠️ [365] fetchOddsForFixture failed for ${externalId}:`, err.message);
    return null;
  }
};

// תוצאה למשחק שכבר נגמר - מקבל apiId (פורמט "365_12345")
// מחזיר תוצאה ב-90 דקות + finalScore כולל הארכה/פנדלים אם המשחק התארך
const fetchResult = async (externalId) => {
  if (!externalId) return null;
  const id = externalId.startsWith('365_') ? externalId.slice(4) : externalId;
  try {
    // endpoint /game/ מחזיר אובייקט מלא עם stages
    const json = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
    const game = json.game;
    if (!game) return null;
    const finished = game.statusGroup === 4 || /הסתיים|finished|ended/i.test(game.statusText || game.shortStatusText || '');
    if (!finished) return null;

    // 365scores stages:
    // id=7 מחצית, id=9 סוף 90 דקות, id=10 הארכה, id=11 פנדלים (לא בטוח), id=1 תוצאה נוכחית
    const stages = game.stages || [];
    const stage90 = stages.find((s) => s.id === 9);
    const stageET = stages.find((s) => s.id === 10);
    const stagePens = stages.find((s) => s.name?.includes('פנדל') || s.name?.toLowerCase().includes('penalt'));
    const stageCurrent = stages.find((s) => s.isCurrent || s.id === 1);

    // תוצאה ב-90 דקות
    let team1Goals, team2Goals;
    let check90 = false;
    if (stageET) {
      // הארכה: לפי השלב של כל שער, כי "סוף 90 דקות" של 365 לא תמיד נכון
      const reg = regulationScore(game, stage90, stageET);
      team1Goals = reg.team1Goals ?? stageET.homeCompetitorScore;
      team2Goals = reg.team2Goals ?? stageET.awayCompetitorScore;
      check90 = reg.unsure;
    } else if (stage90) {
      team1Goals = stage90.homeCompetitorScore;
      team2Goals = stage90.awayCompetitorScore;
    } else if (stageCurrent) {
      // אין stage נפרד ל-90 - המשחק לא עבר הארכה, התוצאה הנוכחית = 90 דקות
      team1Goals = stageCurrent.homeCompetitorScore;
      team2Goals = stageCurrent.awayCompetitorScore;
    } else {
      // fallback - השדה הראשי
      team1Goals = game.homeCompetitor?.score;
      team2Goals = game.awayCompetitor?.score;
    }

    if (team1Goals == null || team2Goals == null || team1Goals < 0 || team2Goals < 0) return null;

    // אם המשחק עבר הארכה - בונים finalScore
    let finalScore = null;
    if (stageET) {
      finalScore = {
        team1Goals: stageET.homeCompetitorScore,
        team2Goals: stageET.awayCompetitorScore
      };
      if (stagePens) {
        finalScore.penalties = {
          team1: stagePens.homeCompetitorScore,
          team2: stagePens.awayCompetitorScore
        };
      }
    }

    return {
      team1Goals: Math.round(team1Goals),
      team2Goals: Math.round(team2Goals),
      finalScore,
      ...(check90 ? { check90: true } : {}),
      // השמות בסדר של 365 (בית/חוץ) - כדי שהסנכרון יזהה משחק שאצלנו בסדר הפוך
      homeName: game.homeCompetitor?.name || null,
      awayName: game.awayCompetitor?.name || null
    };
  } catch (err) {
    console.warn(`⚠️ [365] fetchResult failed for ${externalId}:`, err.message);
    return null;
  }
};

// ── תובנות טרום-משחק ─────────────────────────────────────────────
// לוגו קבוצה לפי competitor.id
const competitorImgUrl = (id, size = 64) =>
  id ? `https://imagecache.365scores.com/image/upload/f_png,w_${size},h_${size},c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v9/Competitors/${id}` : null;

// תוצאת משחק מנקודת מבט של קבוצה מסוימת
const outcomeFor = (game, teamId) => {
  const isHome = game.homeCompetitor?.id === teamId;
  const gf = isHome ? game.homeCompetitor?.score : game.awayCompetitor?.score;
  const ga = isHome ? game.awayCompetitor?.score : game.homeCompetitor?.score;
  if (gf == null || ga == null || gf < 0 || ga < 0) return null;
  return {
    isHome,
    goalsFor: Math.round(gf),
    goalsAgainst: Math.round(ga),
    outcome: gf > ga ? 'W' : gf === ga ? 'D' : 'L',
    opponent: isHome ? game.awayCompetitor?.name : game.homeCompetitor?.name,
    opponentId: isHome ? game.awayCompetitor?.id : game.homeCompetitor?.id,
    opponentLogo: competitorImgUrl(isHome ? game.awayCompetitor?.id : game.homeCompetitor?.id),
    date: game.startTime ? game.startTime.slice(0, 10) : null,
    competition: game.competitionDisplayName || null
  };
};

const finishedNewestFirst = (games) =>
  (games || [])
    .filter((g) => g.statusGroup === 4)
    .sort((a, b) => new Date(b.startTime) - new Date(a.startTime));

// הנתיב לעמוד הישן יותר של אותה רשימה. 365 מחזיר נתיב מלא שכולל כבר /web.
const olderPagePath = (json) => {
  const prev = json?.paging?.previousPage;
  return prev ? prev.replace(/^\/web/, '') : null;
};

// כל המשחקים שהסתיימו של קבוצה (על פני כל המסגרות), החדשים ראשונים.
// מוחזר גם מצביע לעמוד הקודם, כדי שחיפוש ראש-בראש יוכל להמשיך מכאן
// במקום לשלוף שוב את אותו עמוד ראשון.
const fetchTeamGamesPage = async (competitorId) => {
  try {
    const json = await apiGet(`/games/results/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&competitors=${competitorId}`);
    return { games: finishedNewestFirst(json.games), nextPath: olderPagePath(json) };
  } catch (err) {
    console.warn(`⚠️ [365] fetchTeamGames failed for ${competitorId}:`, err.message);
    return { games: [], nextPath: null, failed: true };
  }
};

const fetchTeamGames = async (competitorId) => (await fetchTeamGamesPage(competitorId)).games;

// מפגשים קודמים בין שתי קבוצות.
//
// ל-365 אין endpoint ייעודי לראש-בראש - competitors= הוא סינון "או", לא "וגם".
// לכן דופדפים אחורה בתוצאות של קבוצה אחת ומסננים את המשחקים מול היריבה.
// עמוד אחד מכסה חצי עונה בערך, ולכן בלי דפדוף כמעט תמיד יוצא ריק - וזו
// הסיבה שהחלון הציג "אין מפגשים" גם לזוגות שנפגשים כל שנה.
//
// שני ספים ולא אחד: מתאמצים באמת עד MIN_H2H מפגשים, כי סעיף שמראה מפגש
// אחד לא שווה יותר מסעיף ריק; ומעבר לזה מפסיקים מהר. 365 מאט מאוד תחת
// בקשות רצופות (עמוד בודד יכול לקחת 4 שניות), ולכן יש גם תקציב זמן רך
// שנכנס לתוקף רק אחרי שהמינימום הושג, וגם גבול עליון מוחלט.
//
// התוצאה נשמרת ב-cache של החלון כולו לשש שעות, כך שרק הצופה הראשון משלם.
const MIN_H2H = 3;
const WANTED_H2H = 5;
const MAX_H2H_PAGES = 10;
const H2H_SOFT_BUDGET_MS = 6000;
const H2H_HARD_BUDGET_MS = 20000;

const fetchHeadToHead = async (
  teamId,
  opponentId,
  { seedGames = [], seedNextPath = null, excludeGameId = null, onError = null } = {}
) => {
  if (!teamId || !opponentId) return [];

  // המשחק הנוכחי עצמו מסונן כאן ולא אצל הקורא, כדי שספירת המפגשים
  // תתייחס למה שבאמת יוצג ולא תיעצר על מפגש שממילא יורד
  const isMeeting = (g) => {
    if (excludeGameId != null && g.id === excludeGameId) return false;
    const ids = [g.homeCompetitor?.id, g.awayCompetitor?.id];
    return ids.includes(teamId) && ids.includes(opponentId);
  };

  const meetings = seedGames.filter(isMeeting);
  let path = seedNextPath;
  const started = Date.now();
  let pagesFetched = 0;

  try {
    for (let page = 0; page < MAX_H2H_PAGES; page++) {
      if (!path) break;                                    // נגמרה ההיסטוריה
      if (meetings.length >= WANTED_H2H) break;             // יותר מספיק
      const elapsed = Date.now() - started;
      if (elapsed > H2H_HARD_BUDGET_MS) break;
      if (meetings.length >= MIN_H2H && elapsed > H2H_SOFT_BUDGET_MS) break;

      const json = await apiGet(path);
      pagesFetched++;
      meetings.push(...finishedNewestFirst(json.games).filter(isMeeting));
      path = olderPagePath(json);
    }
  } catch (err) {
    console.warn(`⚠️ [365] fetchHeadToHead ${teamId} vs ${opponentId} failed:`, err.message);
    if (onError) onError(err);
  }

  if (meetings.length < MIN_H2H) {
    console.log(
      `ℹ️ [365] h2h ${teamId} vs ${opponentId}: ${meetings.length} מפגשים ` +
      `אחרי ${pagesFetched} עמודים (${Date.now() - started}ms)` +
      `${path ? '' : ' - נגמרה ההיסטוריה'}`
    );
  }

  return meetings.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
};

// ── xG (שערים צפויים) ─────────────────────────────────────────────
// 365 נותנים xG לכל משחק בליגות הגדולות (סטטיסטיקה 76 ב-/game/stats). אין
// בקשה לכמה משחקים יחד, ולכן: מקביליות מוגבלת, תקציב זמן, ו-cache ארוך -
// משחק שהסתיים לא משתנה, אז כל משחק נשלף פעם אחת בשבוע לכל היותר.
// ליגה בלי xG נשמרת כ"אין" כדי לא לשאול שוב.
const XG_STAT_ID = 76;
const XG_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const XG_NONE_TTL_MS = 24 * 60 * 60 * 1000;
const XG_GAMES_PER_TEAM = 8;
const XG_CONCURRENCY = 4;
const XG_BUDGET_MS = 7000;
const xgCache = new Map();

const fetchGameXg = async (gameId) => {
  const hit = xgCache.get(gameId);
  if (hit && Date.now() - hit.at < (hit.xg ? XG_TTL_MS : XG_NONE_TTL_MS)) return hit.xg;
  const json = await apiGet(`/game/stats/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&games=${gameId}`);
  const xg = {};
  for (const st of json.statistics || []) {
    if (st.id !== XG_STAT_ID || st.competitorId == null) continue;
    const v = parseFloat(st.value);
    if (Number.isFinite(v)) xg[st.competitorId] = v;
  }
  const value = Object.keys(xg).length === 2 ? xg : null;
  xgCache.set(gameId, { xg: value, at: Date.now() });
  return value;
};

// מפת gameId -> { competitorId: xG } למשחקים האחרונים של שתי הקבוצות.
// מה שלא הספיק להגיע בתקציב הזמן פשוט חסר, והתחזית משתמשת שם בשערים
const fetchRecentXg = async (gameLists) => {
  const ids = [...new Set(gameLists.flatMap((gs) => gs.slice(0, XG_GAMES_PER_TEAM).map((g) => g.id)).filter(Boolean))];
  const out = new Map();
  const started = Date.now();
  let next = 0;
  const worker = async () => {
    while (next < ids.length && Date.now() - started < XG_BUDGET_MS) {
      const id = ids[next++];
      try {
        const xg = await fetchGameXg(id);
        if (xg) out.set(id, xg);
      } catch (err) {
        console.warn(`⚠️ [365] xG for game ${id} failed:`, err.message);
      }
    }
  };
  const timeout = new Promise((resolve) => setTimeout(resolve, XG_BUDGET_MS + 500));
  await Promise.race([Promise.all(Array.from({ length: XG_CONCURRENCY }, worker)), timeout]);
  return new Map(out);
};

const avg = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null);
const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

// בונה בלוק נתונים לקבוצה אחת
const buildTeamBlock = (competitor, games, standingsRows, formSize, xgByGame = new Map()) => {
  const teamId = competitor?.id;
  const form = games
    .map((g) => outcomeFor(g, teamId))
    .filter(Boolean)
    .slice(0, formSize);

  const row = standingsRows.find((r) => r.competitor?.id === teamId);
  const table = row
    ? {
        position: row.position,
        points: row.points,
        played: row.gamePlayed,
        won: row.gamesWon,
        drawn: row.gamesEven,
        lost: row.gamesLost,
        goalsFor: row.for,
        goalsAgainst: row.against,
        goalDiff: (row.for ?? 0) - (row.against ?? 0)
      }
    : null;

  const formPoints = form.reduce((s, f) => s + (f.outcome === 'W' ? 3 : f.outcome === 'D' ? 1 : 0), 0);

  return {
    id: teamId,
    name: competitor?.name || null,
    logo: competitorImgUrl(teamId, 96),
    color: competitor?.color || null,
    table,
    form,
    formPoints,
    formMax: form.length * 3,
    avgScored: round1(avg(form.map((f) => f.goalsFor))),
    avgConceded: round1(avg(form.map((f) => f.goalsAgainst))),
    // xG ממוצע במשחקי הכושר שיש להם xG (null בליגות בלי הנתון)
    ...(() => {
      const withXg = games.slice(0, formSize).map((g) => {
        const x = xgByGame.get(g.id);
        if (!x) return null;
        const oppId = g.homeCompetitor?.id === teamId ? g.awayCompetitor?.id : g.homeCompetitor?.id;
        return x[teamId] != null && x[oppId] != null ? { f: x[teamId], a: x[oppId] } : null;
      }).filter(Boolean);
      return {
        xgFor: withXg.length >= 2 ? round1(avg(withXg.map((x) => x.f))) : null,
        xgAgainst: withXg.length >= 2 ? round1(avg(withXg.map((x) => x.a))) : null
      };
    })(),
    cleanSheets: form.filter((f) => f.goalsAgainst === 0).length,
    failedToScore: form.filter((f) => f.goalsFor === 0).length
  };
};

// הסתברות משתמעת מיחסים, מנורמלת (הסרת מרווח הבוקמייקר)
const impliedProbabilities = (odds) => {
  if (!odds) return null;
  const raw = { home: odds.homeWin ? 1 / odds.homeWin : 0, draw: odds.draw ? 1 / odds.draw : 0, away: odds.awayWin ? 1 / odds.awayWin : 0 };
  const total = raw.home + raw.draw + raw.away;
  if (!total) return null;
  return {
    home: Math.round((raw.home / total) * 100),
    draw: Math.round((raw.draw / total) * 100),
    away: Math.round((raw.away / total) * 100)
  };
};

// התחזית עצמה - services/matchPredictor.js (טבלה, כושר מתוקנן ליריבה ויחסים)

// אוסף את כל התובנות למשחק אחד. externalId בפורמט "365_12345"
// טרי: שש שעות, או לתמיד אחרי שהמשחק נגמר - נתוני טרום-משחק כבר לא משתנים
const insightsFresh = (v, age) => (v && v.statusGroup === 4) || age < CACHE_TTL_MS;

const fetchTeamInsights = async (externalId, { refresh = false, formSize = 5 } = {}) => {
  if (!externalId) return null;
  const id = externalId.startsWith('365_') ? externalId.slice(4) : externalId;
  const cacheKey = `365_insights_${id}_${formSize}`;
  return persisted(cacheKey, { refresh, isFresh: insightsFresh }, () => buildTeamInsights(externalId, id, { refresh, formSize }));
};

const buildTeamInsights = async (externalId, id, { refresh, formSize }) => {
  const gameJson = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
  const game = gameJson.game;
  if (!game) return { value: null, save: false };

  const homeC = game.homeCompetitor;
  const awayC = game.awayCompetitor;

  // טבלה - לא קיימת בגביעים, נכשל בשקט
  let standingsRows = [];
  try {
    const st = await apiGet(`/standings/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&competitions=${game.competitionId}`);
    standingsRows = (st.standings || []).flatMap((s) => s.rows || []);
  } catch (err) {
    console.warn(`⚠️ [365] standings unavailable for competition ${game.competitionId}:`, err.message);
  }

  const [homePage, awayPage] = await Promise.all([
    fetchTeamGamesPage(homeC?.id),
    fetchTeamGamesPage(awayC?.id)
  ]);
  const homeGames = homePage.games;
  const awayGames = awayPage.games;

  // חלון שחסר בו חלק בגלל תקלה אצל 365 מוצג, אבל לא נשמר ל-cache: אחרת
  // 504 בודד היה משאיר את כל הצופים בלי הנתונים של אותה קבוצה לשש שעות
  let partial = Boolean(homePage.failed || awayPage.failed);

  const xgByGame = await fetchRecentXg([homeGames, awayGames]);

  const home = buildTeamBlock(homeC, homeGames, standingsRows, formSize, xgByGame);
  const away = buildTeamBlock(awayC, awayGames, standingsRows, formSize, xgByGame);

  // ראש בראש. המשחק הנוכחי עצמו מסונן החוצה - כשהוא כבר הסתיים הוא חוזר
  // בתוצאות של הקבוצה, ואין טעם להציג אותו כ"מפגש קודם" של עצמו.
  const h2hGames = await fetchHeadToHead(homeC?.id, awayC?.id, {
    seedGames: homeGames,
    seedNextPath: homePage.nextPath,
    excludeGameId: game.id,
    onError: () => { partial = true; }
  });

  const h2h = h2hGames
    .map((g) => {
      const o = outcomeFor(g, homeC?.id);
      if (!o) return null;
      return {
        date: o.date,
        competition: o.competition,
        homeTeamWasHome: o.isHome,
        homeGoals: o.goalsFor,
        awayGoals: o.goalsAgainst,
        winner: o.outcome === 'W' ? 'home' : o.outcome === 'L' ? 'away' : 'draw'
      };
    })
    .filter(Boolean)
    .slice(0, WANTED_H2H);

  const odds = await fetchOddsForFixture(externalId, refresh);

  const insights = {
    gameId: game.id,
    competition: game.competitionDisplayName || null,
    startTime: game.startTime || null,
    statusText: game.statusText || null,
    // 1 = טרם החל, 3 = חי, 4 = הסתיים. ווינר מורידים יחסים כשהמשחק מתחיל
    statusGroup: game.statusGroup ?? null,
    venue: game.venue?.name || null,
    home,
    away,
    h2h,
    h2hSummary: {
      homeWins: h2h.filter((m) => m.winner === 'home').length,
      draws: h2h.filter((m) => m.winner === 'draw').length,
      awayWins: h2h.filter((m) => m.winner === 'away').length
    },
    odds,
    impliedProbabilities: impliedProbabilities(odds),
    prediction: predictMatch({
      homeId: homeC?.id,
      awayId: awayC?.id,
      standingsRows,
      homeGames,
      awayGames,
      odds,
      xgByGame
    })
  };

  if (partial) {
    console.warn(`⚠️ [365] insights ${id}: חסר חלק בגלל תקלה ב-365 - מוצג בלי לשמור, הצופה הבא ינסה שוב`);
  }
  return { value: insights, save: !partial };
};

// ── נתונים מורחבים (הגדרה "נתונים מורחבים" אצל המשתמש) ─────────────────
// פצועים ומושעים, הרכב (משוער או רשמי), שחקני מפתח, הצבעת קהל 365, טרנדים,
// שופט ואצטדיון. בקשה אחת למשחק ואחת לטרנדים. ה-cache קצר יותר כשהמשחק קרוב,
// כי ההרכב הרשמי מתפרסם כשעה לפני
const LINEUP_STATUS = { 1: 'starting', 2: 'sub', 3: 'missing', 5: 'doubtful' };

// 365 מחזירים לפעמים את מועד החזרה באנגלית ("Late February 2026") גם בעברית
const MONTHS_HE = { january: 'ינואר', february: 'פברואר', march: 'מרץ', april: 'אפריל', may: 'מאי', june: 'יוני', july: 'יולי', august: 'אוגוסט', september: 'ספטמבר', october: 'אוקטובר', november: 'נובמבר', december: 'דצמבר' };
const PART_HE = { early: 'תחילת', mid: 'אמצע', middle: 'אמצע', late: 'סוף', end: 'סוף' };
const hebrewReturn = (s) => {
  if (!s || /[א-ת]/.test(s)) return s || null;
  const m = String(s).trim().match(/^(early|mid|middle|late|end)?\s*(?:of\s+)?([a-z]+)\s*(\d{4})?$/i);
  // גם קיצורים (Jan, Sept)
  const month = m && Object.keys(MONTHS_HE).find((k) => k.startsWith(m[2].toLowerCase().slice(0, 3)));
  if (month) {
    return [m[1] ? PART_HE[m[1].toLowerCase()] : null, MONTHS_HE[month], m[3] || null].filter(Boolean).join(' ');
  }
  if (/doubt/i.test(s)) return 'בספק למשחק';
  if (/unknown/i.test(s)) return 'לא ידוע';
  return s;
};

const extendedTeam = (competitor, membersById) => {
  const l = competitor?.lineups;
  const people = (l?.members || []).map((m) => {
    const info = membersById.get(m.id) || {};
    return {
      name: info.name || info.shortName || null,
      number: info.jerseyNumber ?? null,
      position: m.formation?.name || m.position?.name || null,
      status: LINEUP_STATUS[m.status] || null,
      reason: m.injury?.reason || m.suspension?.reason || null,
      expectedReturn: hebrewReturn(m.injury?.expectedReturn)
    };
  }).filter((p) => p.name && p.status);
  return {
    // "משוער" (לפני שההרכב פורסם) או "רשמי"
    lineupProbable: l ? Boolean(l.isProbable) : null,
    formation: l?.formation || null,
    starters: people.filter((p) => p.status === 'starting').map(({ name, number, position }) => ({ name, number, position })),
    missing: people.filter((p) => p.status === 'missing' || p.status === 'doubtful')
      .map(({ name, position, status, reason, expectedReturn }) => ({ name, position, doubtful: status === 'doubtful', reason, expectedReturn }))
  };
};

const fetchExtendedInsights = async (externalId) => {
  if (!externalId) return null;
  const id = externalId.startsWith('365_') ? externalId.slice(4) : externalId;
  const wrapped = await persisted(`365_extended_${id}`, { isFresh: (w, age) => !!w && age < w.ttl }, () => buildExtendedInsights(id));
  return wrapped ? wrapped.value : null;
};

const buildExtendedInsights = async (id) => {
  const gameJson = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
  const g = gameJson.game;
  if (!g) return { value: null, save: false };
  const membersById = new Map((g.members || []).map((m) => [m.id, m]));
  const homeId = g.homeCompetitor?.id;
  const awayId = g.awayCompetitor?.id;

  const performer = (p) => (p ? {
    name: p.name || p.shortName || null,
    position: p.positionName || null,
    stats: (p.stats || []).map((x) => ({ name: x.name, value: x.value }))
  } : null);

  const preds = g.promotedPredictions?.predictions || [];
  const voteOf = (pr) => (pr ? {
    total: pr.totalVotes || 0,
    options: (pr.options || []).map((o) => ({ name: o.name, percent: o.vote?.percentage ?? null }))
  } : null);
  const winner = preds.find((x) => x.type === 1);
  const overUnder = preds.find((x) => x !== winner && /מעל|מתחת|over|under/i.test(x.title || ''));

  let trends = [];
  try {
    const t = await apiGet(`/trends/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&games=${id}`);
    trends = (t.trends || [])
      .filter((x) => x.text)
      .map((x) => {
        const ids = x.competitorIds || [];
        const side = ids.length === 1 ? (ids[0] === homeId ? 'home' : ids[0] === awayId ? 'away' : null) : 'both';
        return { text: x.text, side };
      })
      .slice(0, 8);
  } catch (err) {
    console.warn(`⚠️ [365] trends for ${id} failed:`, err.message);
  }

  const value = {
    gameId: g.id,
    home: { id: homeId, name: g.homeCompetitor?.name || null, ...extendedTeam(g.homeCompetitor, membersById) },
    away: { id: awayId, name: g.awayCompetitor?.name || null, ...extendedTeam(g.awayCompetitor, membersById) },
    hasLineups: Boolean(g.hasLineups),
    topPerformers: (g.topPerformers?.categories || []).map((c) => ({
      category: c.name, home: performer(c.homePlayer), away: performer(c.awayPlayer)
    })).filter((c) => c.home || c.away),
    votes: winner && winner.showVotes !== false ? {
      total: winner.totalVotes || 0,
      // לפי הסדר: בית, תיקו, חוץ
      home: winner.options?.[0]?.vote?.percentage ?? null,
      draw: winner.options?.[1]?.vote?.percentage ?? null,
      away: winner.options?.[2]?.vote?.percentage ?? null
    } : null,
    overUnder: voteOf(overUnder),
    overUnderTitle: overUnder?.title || null,
    trends,
    referee: (g.officials || [])[0]?.name || null,
    venue: g.venue ? { name: g.venue.name || null, capacity: g.venue.capacity || null } : null
  };
  const msToKick = g.startTime ? new Date(g.startTime).getTime() - Date.now() : Infinity;
  // אחרי שהמשחק נגמר שום דבר כאן לא משתנה - שומרים לתמיד
  const finished = g.statusGroup === 4;
  const ttl = finished ? Infinity : msToKick < 3 * 3600e3 ? 10 * 60e3 : 60 * 60e3;
  return { value: { value, ttl: finished ? Number.MAX_SAFE_INTEGER : ttl }, save: true };
};

// ── חיפוש תחרויות ─────────────────────────────────────────────────
// כדי לחבר ליגה חדשה צריך את מזהה התחרות ב-365, ומספר שגוי לא נכשל אלא
// מצביע בשקט על תחרות אחרת. לכן שואלים את 365 עצמם במקום לנחש.
//
// ל-365 אין endpoint מתועד לרשימת תחרויות, ולכן מנסים כמה נתיבים מוכרים
// ומחזירים את הראשון שהחזיר רשימה. אם אף אחד לא הצליח מוחזר גם אבחון -
// מה חזר בפועל מכל נתיב - כדי שאפשר יהיה לתקן לפי עובדות ולא בניחוש.
const COMMON_QUERY = 'appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6';

const COMPETITION_PATHS = [
  `/competitions/?${COMMON_QUERY}`,
  `/search/?${COMMON_QUERY}&filter=competitions&query=`
];

const asArray = (v) => (Array.isArray(v) ? v : []);

// התחרויות עשויות לשבת תחת כמה מפתחות, תלוי בנתיב
const extractCompetitions = (json) =>
  asArray(json?.competitions).length ? asArray(json.competitions) : asArray(json?.results?.competitions);

const toCompetition = (json) => {
  const countryById = new Map(asArray(json?.countries).map((c) => [c.id, c.name]));
  return extractCompetitions(json).map((c) => ({
    id: c.id,
    name: c.name,
    country: c.countryId != null ? countryById.get(c.countryId) || null : null,
    countryId: c.countryId ?? null,
    sportId: c.sportId ?? null
  }));
};

const fetchAllCompetitions = async (refresh = false) => {
  const cacheKey = '365_competitions';
  if (!refresh) {
    const hit = cacheGet(cacheKey);
    if (hit) return hit;
  }

  const diagnostics = [];
  for (const path of COMPETITION_PATHS) {
    try {
      const json = await apiGet(path);
      const competitions = extractCompetitions(json);
      if (competitions.length > 0) {
        const value = { source: path, competitions: toCompetition(json) };
        cacheSet(cacheKey, value);
        return value;
      }
      diagnostics.push({ path, ok: true, topLevelKeys: Object.keys(json || {}).slice(0, 15), competitions: 0 });
    } catch (err) {
      diagnostics.push({ path, ok: false, error: err.message });
    }
  }

  return { source: null, competitions: [], diagnostics };
};

// חיפוש אצל 365 עצמם, ולא בתוך הרשימה השמורה.
//
// הרשימה הכללית מחזירה את התחרויות המובילות בלבד. גביע הטוטו, מוקדמות
// המונדיאל ואליפות אירופה אינם בה - ולכן חיפוש בתוכה החזיר אפס תוצאות
// לתחרויות שקיימות אצל 365 היטב. נקודת החיפוש מכירה גם אותן.
const searchCompetitionsLive = async (query) => {
  const term = String(query || '').trim();
  if (!term) return [];
  try {
    const json = await apiGet(
      `/search/?${COMMON_QUERY}&filter=competitions&query=${encodeURIComponent(term)}`
    );
    return toCompetition(json);
  } catch (err) {
    // החיפוש הוא הרחבה של הרשימה השמורה, לא תחליף לה
    console.warn(`⚠️ [365] חיפוש תחרויות נכשל (${term}): ${err.message}`);
    return [];
  }
};

// חיפוש לפי שם התחרות או שם המדינה. 365 מחזירים עברית (langId=2), ולכן
// "גביע" ו-"אנגליה" עובדים כמו שהם.
//
// שני מקורות שמאוחדים לרשימה אחת: החיפוש החי אצל 365, שמכיר גם תחרויות
// שאינן ברשימה הכללית, והרשימה השמורה - שממשיכה לענות גם כשהחיפוש נכשל
const searchCompetitions = async (query, { refresh = false } = {}) => {
  const all = await fetchAllCompetitions(refresh);
  const needle = String(query || '').trim().toLowerCase();

  const isFootball = (c) => c.sportId == null || c.sportId === 1;

  // sportId 1 = כדורגל. כשהשדה חסר לא מסננים, כדי לא לאבד תוצאות
  const football = all.competitions.filter(isFootball);
  const local = needle
    ? football.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(needle) ||
          (c.country || '').toLowerCase().includes(needle)
      )
    : football;

  const live = needle ? (await searchCompetitionsLive(query)).filter(isFootball) : [];

  // החיפוש החי קודם - הוא הספציפי יותר - ובלי כפילויות לפי מזהה
  const byId = new Map();
  for (const c of [...live, ...local]) {
    if (c && c.id != null && !byId.has(c.id)) byId.set(c.id, c);
  }
  const matched = [...byId.values()];

  return {
    source: all.source,
    total: all.competitions.length,
    liveCount: live.length,
    count: matched.length,
    competitions: matched.slice(0, 50),
    ...(all.diagnostics ? { diagnostics: all.diagnostics } : {})
  };
};

// באיזה ערוץ ישראלי המשחק משודר. ברשימות המשחקים יש רק דגל hasTVNetworks,
// והשמות עצמם מגיעים רק בנתיב של משחק בודד. countryId=6 הוא ישראל.
// מחזיר [{ name, website }] - ריק אם אין שידור ידוע
const pickIsraeliChannels = (game) => (Array.isArray(game?.tvNetworks) ? game.tvNetworks : [])
  .filter((n) => n && n.name && (n.countryId === 6 || n.countryId == null))
  .map((n) => ({ name: String(n.name).trim(), website: n.website || null }))
  .filter((n, i, all) => all.findIndex((x) => x.name === n.name) === i);

// צבעי החולצות של שתי הקבוצות. לכל קבוצה ב-365 יש color (תלבושת ראשית)
// ו-awayColor (תלבושת שנייה). המארחת בצבע הראשי. האורחת בצבע הראשי שלה,
// אלא אם הוא קרוב מדי לזה של המארחת - אז בתלבושת השנייה, כמו במגרש.
const HEX = /^#?([0-9a-f]{6})$/i;
const normHex = (c) => {
  const m = HEX.exec(String(c || '').trim());
  return m ? `#${m[1].toUpperCase()}` : null;
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const colorDistance = (a, b) => {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
};
const CLASH = 110;

const pickKitColors = (home, away) => {
  const homeColor = normHex(home?.color) || normHex(home?.awayColor);
  const awayMain = normHex(away?.color);
  const awaySecond = normHex(away?.awayColor);
  let awayColor = awayMain || awaySecond;
  if (homeColor && awayMain && awaySecond && colorDistance(homeColor, awayMain) < CLASH
      && colorDistance(homeColor, awaySecond) > colorDistance(homeColor, awayMain)) {
    awayColor = awaySecond;
  }
  return { homeColor: homeColor || null, awayColor: awayColor || null };
};

// צבעים לפי הסדר שלנו (team1/team2). משחק שנשמר הפוך מהבית/חוץ של 365
// מזוהה לפי מזהה הקבוצה ששמור עליו
const kitColorsForMatch = (game, team1ExternalId) => {
  const { homeColor, awayColor } = pickKitColors(game?.homeCompetitor, game?.awayCompetitor);
  const flipped = team1ExternalId != null && game?.awayCompetitor?.id != null
    && String(team1ExternalId) === String(game.awayCompetitor.id);
  return flipped
    ? { team1Color: awayColor, team2Color: homeColor }
    : { team1Color: homeColor, team2Color: awayColor };
};

// ערוצי שידור וצבעי חולצות של משחק אחד - שניהם מאותה בקשה
// האם בתחרות (ובשלב) יש הארכה - נלמד מתוצאות קודמות, ונשמר לשש שעות
const competitionHasEt = async (game) => {
  const key = `365_et_${game.competitionId}_${game.stageName || ''}`;
  const hit = cacheGet(key);
  if (hit) return hit.value;
  const q = 'appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6';
  const value = await learnCompetition(game.competitionId, game.stageName, {
    results: async (id) => (await apiGet(`/games/results/?${q}&competitions=${id}`))?.games,
    stages: async (id) => (await apiGet(`/game/?${q}&gameId=${id}`))?.game?.stages
  });
  cacheSet(key, { value });
  return value;
};

// המשחקים של התחרות סביב היום: הקרובים והאחרונים
const competitionGames = async (competitionId) => {
  const key = `365_comp_games_${competitionId}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const q = `appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&competitions=${competitionId}`;
  const [a, b] = await Promise.all([apiGet(`/games/fixtures/?${q}`), apiGet(`/games/results/?${q}`)]);
  const games = [...(a?.games || []), ...(b?.games || [])];
  cacheSet(key, games);
  return games;
};

// { auto, reason } למשחק שעוד לא התחיל; null = כבר התחיל, לא נוגעים בזיהוי
const extraTimeInfo = async (game) => {
  if (!game || (game.homeCompetitor?.score ?? -1) >= 0) return null;
  const ask = isKnockout(game) && Number(game.legNum) !== 1;
  if (!ask) return classify(game, null);
  const full = game.legNum ? game : withLeg(game, await competitionGames(game.competitionId).catch(() => []));
  return classify(full, await competitionHasEt(game).catch(() => null));
};

const fetchGameExtras = async (externalId, team1ExternalId = null) => {
  if (!externalId) return { channels: [], colors: { team1Color: null, team2Color: null } };
  const id = String(externalId).startsWith('365_') ? String(externalId).slice(4) : String(externalId);
  const json = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
  return { channels: pickIsraeliChannels(json?.game), colors: kitColorsForMatch(json?.game, team1ExternalId), et: await extraTimeInfo(json?.game) };
};

const fetchTvChannels = async (externalId) => {
  if (!externalId) return [];
  const id = String(externalId).startsWith('365_') ? String(externalId).slice(4) : String(externalId);
  const json = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
  return pickIsraeliChannels(json?.game);
};

// כל המשחקים של כמה תחרויות בטווח, בבקשה אחת, כולל מה שצריך כדי לדרג אותם
// (services/matchInterest.js): פופולריות הקבוצות, הליגה שלהן והשלב
const fetchSchedule = async ({ competitionIds, fromDate, toDate }) => {
  const cacheKey = `365_sched_${competitionIds.join(',')}_${fromDate}_${toDate}`;
  const hit = cacheGet(cacheKey);
  if (hit) return hit;
  const wanted = new Set(competitionIds.map(Number));
  const json = await apiGet(`/games/allscores/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&competitions=${competitionIds.join(',')}&startDate=${toApiDate(fromDate)}&endDate=${toApiDate(toDate)}`);
  const team = (c) => ({
    id: Number(c?.id), name: c?.name || 'לא ידוע', popularity: Number(c?.popularityRank) || 0,
    countryId: c?.countryId ?? null, mainCompetitionId: c?.mainCompetitionId ?? null
  });
  const list = (Array.isArray(json?.games) ? json.games : [])
    // המסנן של הספק לא תמיד מכובד (ראה fetchUpcomingFixtures)
    .filter((g) => wanted.has(Number(g?.competitionId)) && Number.isFinite(Date.parse(g.startTime)))
    .map((g) => {
      const { homeColor, awayColor } = pickKitColors(g.homeCompetitor, g.awayCompetitor);
      return {
        apiId: `365_${g.id}`, competitionId: Number(g.competitionId),
        kickoffIso: new Date(g.startTime).toISOString(),
        leagueName: g.competitionDisplayName || null,
        stage: g.stageName || null,
        round: (g.roundName && g.roundNum != null && !/\d/.test(g.roundName) ? `${g.roundName} ${g.roundNum}` : g.stageName || g.roundName) || g.groupName || null,
        home: team(g.homeCompetitor), away: team(g.awayCompetitor),
        team1LogoUrl: competitorImg(g.homeCompetitor?.id), team2LogoUrl: competitorImg(g.awayCompetitor?.id),
        team1Color: homeColor, team2Color: awayColor
      };
    });
  if (list.length > 0) cacheSet(cacheKey, list);
  return list;
};

// טבלת תחרות: Map(מזהה קבוצה -> { position, points, played, size })
const fetchStandings = async (competitionId) => {
  const json = await apiGet(`/standings/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&competitions=${competitionId}`);
  const table = new Map();
  for (const s of json?.standings || []) {
    const rows = s.rows || [];
    for (const r of rows) {
      if (r.competitor?.id == null || table.has(r.competitor.id)) continue;
      table.set(r.competitor.id, { position: r.position, points: r.points, played: r.gamePlayed || 0, size: rows.length });
    }
  }
  return table;
};

// ערוצים ויחסי 1X2 של משחק אחד, מאותה בקשה
const fetchGameBrief = async (externalId) => {
  const cacheKey = `365_brief_${externalId}`;
  const hit = cacheGet(cacheKey);
  if (hit) return hit;
  const id = String(externalId).replace(/^365_/, '');
  const json = await apiGet(`/game/?appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6&gameId=${id}`);
  const brief = { channels: pickIsraeliChannels(json?.game).map((c) => c.name), odds: parseOdds(json?.game) };
  cacheSet(cacheKey, brief);
  return brief;
};

// כל מה ש-365 יודעים על משחק אחד, בלי עיבוד (services/goalReplays.js)
// תיאור השערים בטקסט (באנגלית): [{ playerId, minute, text }], ושמות השוערים.
// הקישור לתיאור מופיע רק בתשובה באנגלית. אין תיאור למשחק הזה = null, ולא שואלים
// שוב רבע שעה. כל תקלה = null: השידור החוזר עובד גם בלי זה
const goalFeeds = new Map(); // gameId -> { url, keepers, until }
const fetchGoalTexts = async (gameId) => {
  const now = Date.now();
  let feed = goalFeeds.get(gameId);
  if (!feed || feed.until < now) {
    const game = (await apiGet(`/game/?${COMMON_QUERY.replace('langId=2', 'langId=1')}&gameId=${gameId}`))?.game;
    let url = null;
    try { const u = new URL(game?.playByPlay?.feedURL); if (u.protocol === 'https:' && u.hostname.endsWith('.365scores.com')) url = u.href; } catch (e) { /* אין תיאור */ }
    const names = new Map((game?.members || []).map((m) => [m.id, m.name]));
    const keepers = [game?.homeCompetitor, game?.awayCompetitor].flatMap((c) => (c?.lineups?.members || []).filter((m) => m.position?.id === 1 || m.yardFormation?.fieldLine === 0).map((m) => names.get(m.id))).filter(Boolean);
    feed = { url, keepers, until: now + (url ? 3 * 36e5 : 15 * 6e4) };
    if (goalFeeds.size > 300) goalFeeds.clear();
    goalFeeds.set(gameId, feed);
  }
  if (!feed.url) return null;
  const res = await fetch(feed.url, { signal: AbortSignal.timeout(5000), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`תיאור המשחק: ${res.status}`);
  const messages = (await res.json())?.Messages || [];
  return {
    keepers: feed.keepers,
    goals: messages.filter((m) => /goal$/i.test(m.TypeName || '') && m.Comment).map((m) => ({ playerId: m.Players?.[0]?.PID, minute: parseInt(m.Timeline, 10) || 0, text: String(m.Comment) }))
  };
};

const fetchRawGame = async (gameId) => (await apiGet(`/game/?${COMMON_QUERY}&gameId=${gameId}`))?.game || null;

module.exports = {
  fetchRawGame,
  fetchGoalTexts,
  fetchSchedule,
  fetchStandings,
  fetchGameBrief,
  pickIsraeliChannels,
  pickKitColors,
  kitColorsForMatch,
  fetchGameExtras,
  fetchTvChannels,
  // מיוצא לבדיקה: פורמט תאריך שגוי בטווח מחזיר רשימה ריקה ולא שגיאה,
  // וזה נשבר בשקט
  toApiDate,
  isConfigured,
  fetchUpcomingFixtures,
  fetchOddsForFixture,
  fetchResult,
  fetchTeamInsights,
  fetchExtendedInsights,
  searchCompetitions
};
