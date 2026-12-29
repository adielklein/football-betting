const express = require('express');
const League = require('../models/League');
const Match = require('../models/Match');
const footballDataApi = require('../services/footballDataApi');
const espnApi = require('../services/espnApi');
const sofaScoreApi = require('../services/sofaScoreApi');
const sportsDbApi = require('../services/sportsDbApi');
const scores365Api = require('../services/scores365Api');
const liveScores = require('../services/liveScores');
const { syncWeekTv } = require('../services/tvChannels');

// בוחר ספק לפי השדה הזמין על הליגה
// עדיפות: 365scores (ראשון - שמות בעברית) > football-data > ESPN > TheSportsDB > SofaScore
const pickProvider = (league) => {
  if (league.scores365CompetitionId) return { name: '365scores', api: scores365Api, codeField: 'scores365CompetitionId' };
  if (league.footballDataCode) return { name: 'football-data.org', api: footballDataApi, codeField: 'footballDataCode' };
  if (league.espnLeagueCode) return { name: 'ESPN', api: espnApi, codeField: 'espnLeagueCode' };
  if (league.sportsDbLeagueId) return { name: 'TheSportsDB', api: sportsDbApi, codeField: 'sportsDbLeagueId' };
  if (league.sofaScoreTournamentId) return { name: 'SofaScore', api: sofaScoreApi, codeField: 'sofaScoreTournamentId' };
  return null;
};

const { requireAdmin, requireUser } = require('../middleware/requireAdmin');
const { requireLeagueManager, fromWeekParam, fromMatchParam, fromBodyWeek, fromCurrentLeague } = require('../middleware/leagueManager');
const router = express.Router();

const formatDateForApi = (d) => {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const israelDateAndTime = (isoString) => {
  const d = new Date(isoString);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(d);
  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    date: `${lookup.day}.${lookup.month}`,
    time: `${lookup.hour}:${lookup.minute}`,
    year: parseInt(lookup.year, 10)
  };
};

// בדיקת תקינות מהירה
router.get('/health', requireUser, (req, res) => {
  const fdConfigured = footballDataApi.isConfigured();
  res.json({
    footballDataConfigured: fdConfigured,
    providers: {
      'football-data.org': fdConfigured ? '✅ מוגדר' : '❌ FOOTBALL_DATA_TOKEN חסר',
      'TheSportsDB': '✅ זמין (חינמי רשמי)',
      'SofaScore (unofficial)': '✅ זמין (לא דורש מפתח)',
      'ESPN (unofficial)': '✅ זמין (לא דורש מפתח)'
    }
  });
});

// 🩺 מה כל נתיב של 365 באמת מחזיר.
//
// לספק אין תיעוד, והניסיון לימד שאי אפשר להניח דבר: נתיב אחד החזיר
// 404 אחרי שעבד שנה, ואחר התעלם ממסנן התחרות והחזיר 814 משחקים מכל
// העולם. השאלות היחידות שחשובות הן שלוש - האם הנתיב עונה, האם הוא
// מכבד את התחרות שביקשנו, והאם הוא מכבד את טווח התאריכים - ולכן
// הבדיקה עונה בדיוק עליהן, לכל נתיב.
//
// רק נתיבים שהמערכת באמת משתמשת בהם. נתיב משוער שמחזיר 404 מוסיף
// אזהרה אדומה על משהו שאיש לא תלוי בו, וזה בדיוק הרעש שהבדיקה הזו
// אמורה לחסוך.
// שדות שנראים כמו ערוץ שידור (tvNetworks וכדומה), בכל עומק עד 3.
// אין לזה תיעוד, ולכן מחפשים לפי השם ומחזירים את הערך כמו שהוא
const TV_KEY = /tv|broadcast|channel|stream/i;
const findTvFields = (obj, depth = 0, prefix = '') => {
  if (!obj || typeof obj !== 'object' || depth > 3) return [];
  const found = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const empty = value == null || value === false || (Array.isArray(value) && value.length === 0) || value === '';
    if (TV_KEY.test(key) && !empty) found.push({ key: path, value: JSON.stringify(value).slice(0, 500) });
    else if (value && typeof value === 'object' && !Array.isArray(value)) found.push(...findTvFields(value, depth + 1, path));
  }
  return found;
};

router.get('/365-health', requireAdmin, async (req, res) => {
  const League = require('../models/League');

  // תחרות אמיתית מהמערכת, כדי שהבדיקה תהיה על משהו שבאמת מבקשים
  const league = req.query.leagueId
    ? await League.findById(req.query.leagueId).lean()
    : await League.findOne({ scores365CompetitionId: { $ne: null } }).sort({ order: 1 }).lean();
  const competitionId = Number(league?.scores365CompetitionId) || 7;

  const two = (n) => String(n).padStart(2, '0');
  const asApiDate = (d) => `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 30);
  const from = new Date();
  const to = new Date(Date.now() + days * 864e5);
  const range = `&startDate=${asApiDate(from)}&endDate=${asApiDate(to)}`;
  const base = 'appTypeId=5&langId=2&timezoneName=Asia/Jerusalem&userCountryId=6';

  const probes = [
    { name: 'לוח משחקים + תחרות + טווח', path: `/games/allscores/?${base}&competitions=${competitionId}${range}` },
    { name: 'לוח משחקים + תחרות בלבד', path: `/games/allscores/?${base}&competitions=${competitionId}` },
    { name: 'לוח משחקים + טווח בלבד', path: `/games/allscores/?${base}${range}` },
    { name: 'עתידיים (fixtures)', path: `/games/fixtures/?${base}&competitions=${competitionId}` },
    { name: 'תוצאות (results)', path: `/games/results/?${base}&competitions=${competitionId}` },
    { name: 'מצב חי (current)', path: `/games/current/?${base}&competitions=${competitionId}` },
    { name: 'רשימת תחרויות', path: `/competitions/?${base}` },
    { name: 'חיפוש תחרויות', path: `/search/?${base}&filter=competitions&query=${encodeURIComponent('ליגה')}` }
  ];

  const check = async ({ name, path }) => {
    const started = Date.now();
    try {
      const response = await fetch(`https://webws.365scores.com/web${path}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'application/json',
          'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8',
          Referer: 'https://www.365scores.com/'
        }
      });

      const row = {
        name,
        path: path.split('?')[0],
        status: response.status,
        ok: response.ok,
        ms: Date.now() - started
      };

      if (!response.ok) return row;

      const json = await response.json().catch(() => ({}));

      // נתיב המשחק הבודד מחזיר game ולא games. אותה בדיקה משרתת את שניהם
      const games = Array.isArray(json?.games)
        ? json.games
        : (json?.game ? [json.game] : []);
      row.games = games.length;
      row.competitions = Array.isArray(json?.competitions) ? json.competitions.length : null;

      if (games.length > 0) {
        // מה בכלל יש באובייקט המשחק.
        //
        // אנחנו קוראים משם חמישה שדות, ואין שום תיעוד לשאר. השאלה
        // "אפשר לדעת אם שער בוטל בגלל VAR" נענית רק מכאן: אם יש מערך
        // אירועים או דגל כזה, השמות יופיעו ברשימה הזו
        const sample = games.find((g) => g?.statusGroup === 3) || games[0];
        row.gameKeys = Object.keys(sample || {}).sort();

        // ומה בתוך מערכי האירועים.
        //
        // events קודם ובמפורש: חיפוש "המפתח הראשון שמכיל event" ברשימה
        // ממוינת מוצא דווקא את chartEvents, וזה מה שהסתיר את מה שחיפשנו
        for (const key of ['events', 'chartEvents', 'stages']) {
          const list = Array.isArray(sample?.[key]) ? sample[key] : null;
          if (!list || list.length === 0) continue;

          row.arrays = row.arrays || {};
          row.arrays[key] = {
            count: list.length,
            keys: Object.keys(list[0] || {}).sort(),
            sample: JSON.stringify(list[0]).slice(0, 400)
          };
        }

        // האם המסנן כובד: כמה מהמשחקים שייכים לתחרות שביקשנו
        row.inCompetition = games.filter((g) => {
          const id = g?.competitionId ?? g?.competition?.id;
          return id != null && Number(id) === competitionId;
        }).length;

        // האם הטווח כובד: באילו תאריכים המשחקים שחזרו
        const times = games
          .map((g) => new Date(g.startTime).getTime())
          .filter((t) => Number.isFinite(t))
          .sort((a, b) => a - b);
        if (times.length > 0) {
          row.firstDate = new Date(times[0]).toISOString().slice(0, 10);
          row.lastDate = new Date(times[times.length - 1]).toISOString().slice(0, 10);
        }

        // מזהה משחק לדגימת הנתיב של משחק בודד
        row.sampleGameId = sample?.id || games[0]?.id || null;

        // שלושה שמות, כדי לראות על מה בכלל מדובר
        row.samples = games.slice(0, 3).map((g) =>
          `${g.homeCompetitor?.name || '?'} - ${g.awayCompetitor?.name || '?'}`
        );

        // ערוצי שידור: באילו משחקים 365 מחזירים ערוץ (לפי userCountryId=6, ישראל)
        const withTv = games
          .map((g) => ({ g, tv: findTvFields(g) }))
          .filter((x) => x.tv.length > 0);
        row.tv = {
          games: withTv.length,
          examples: withTv.slice(0, 4).map(({ g, tv }) => ({
            game: `${g.homeCompetitor?.name || '?'} - ${g.awayCompetitor?.name || '?'}`,
            startTime: g.startTime,
            fields: tv.slice(0, 3)
          }))
        };

        // משחק עתידי, לבדיקת ערוצים במשחק בודד: שידורים מתפרסמים לפני המשחק
        const upcoming = games.find((g) => new Date(g.startTime).getTime() > Date.now());
        row.upcomingGameId = upcoming?.id || null;
      }

      return row;
    } catch (err) {
      return { name, path: path.split('?')[0], status: 0, ok: false, error: err.message, ms: Date.now() - started };
    }
  };

  // בזה אחר זה: בדיקה שמציפה את הספק בבקשות במקביל עלולה לייצר בדיוק
  // את התקלה שהיא באה לאבחן
  const results = [];
  for (const probe of probes) {
    results.push(await check(probe));
  }

  // אובייקט משחק בודד.
  //
  // הרשימות מחזירות סיכום: 44 שדות, בלי אירועים ובלי VAR. הדגלים שכן
  // יש בהן - hasLineups, hasStats, hasMissingPlayers - מתארים מה אפשר
  // לקבל בנתיב של משחק בודד, ולכן התשובה לשאלה "אפשר לדעת למה שער
  // בוטל" נמצאת שם, אם בכלל. נבדק על משחק אמיתי מהתשובות שחזרו
  const sampleGameId = results.map((row) => row.sampleGameId).find(Boolean);
  if (sampleGameId) {
    results.push(await check({
      name: 'משחק בודד (game)',
      path: `/game/?${base}&gameId=${sampleGameId}`
    }));
  }
  const upcomingGameId = results.map((row) => row.upcomingGameId).find(Boolean);
  if (upcomingGameId && upcomingGameId !== sampleGameId) {
    results.push(await check({
      name: 'משחק עתידי בודד (ערוצים)',
      path: `/game/?${base}&gameId=${upcomingGameId}`
    }));
  }

  res.json({
    competitionId,
    league: league ? league.name : null,
    days,
    checkedAt: new Date(),
    probes: results
  });
});

const isValidYmd = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

router.get('/fixtures', requireUser, async (req, res) => {
  try {
    const { leagueId, days = '7', includeOdds = 'false', refresh = 'false', fromDate: fromQ, toDate: toQ } = req.query;
    if (!leagueId) {
      return res.status(400).json({ message: 'leagueId נדרש' });
    }

    const league = await League.findById(leagueId);
    if (!league) return res.status(404).json({ message: 'הליגה לא נמצאה' });

    const provider = pickProvider(league);
    if (!provider) {
      return res.status(400).json({
        message: 'לליגה זו אין מזהה חיצוני (footballDataCode או espnLeagueCode)'
      });
    }

    if (!provider.api.isConfigured()) {
      return res.status(503).json({
        message: `${provider.name} אינו מוגדר. הוסף את משתנה הסביבה המתאים`
      });
    }

    // טווח תאריכים מפורש (למשל "כל המשחקים של השבוע הבא") גובר על "X ימים מהיום",
    // כי מספר ימים קדימה תמיד נמדד מעכשיו ולא מתאים לתכנון שבוע ספציפי
    let fromDate, toDate;
    if (isValidYmd(fromQ) && isValidYmd(toQ)) {
      fromDate = fromQ;
      toDate = toQ;
    } else {
      const daysAhead = Math.min(Math.max(parseInt(days, 10) || 7, 1), 30);
      const today = new Date();
      fromDate = formatDateForApi(today);
      toDate = formatDateForApi(new Date(today.getTime() + daysAhead * 24 * 60 * 60 * 1000));
    }
    const wantOdds = includeOdds === 'true' || includeOdds === '1';
    const forceRefresh = refresh === 'true' || refresh === '1';

    // ספק אחד, בקשה אחת. הייתה כאן שרשרת גיבוי שנכנסה לפעולה כשהספק
    // הראשי החזיר 0, אבל אצל 365 אפס הוא אפס אמיתי - אין משחקים בטווח -
    // ולכן השרשרת רק שילמה ארבעה ספקים בטור על תשובה שהייתה נכונה מלכתחילה.
    // זה גם מה שהפך ליגה ריקה למקרה היקר ביותר במשיכה מרובה.
    const activeProvider = provider;
    let fixtures = [];
    // כישלון מול הספק נבלע כאן והוחזרה רשימה ריקה, בלי הסבר. "אין משחקים
    // בטווח" ו"הספק חסם אותנו" נראו זהים לחלוטין במסך - וזה בדיוק מה
    // שהפך תקלה אחת לשעה של ניחושים
    let providerError = null;
    try {
      fixtures = await provider.api.fetchUpcomingFixtures({
        [provider.codeField]: league[provider.codeField],
        fromDate,
        toDate,
        refresh: forceRefresh
      });
    } catch (primaryErr) {
      console.warn(`⚠️ [external] provider ${provider.name} failed:`, primaryErr.message);
      providerError = primaryErr.message;
      fixtures = [];
    }

    const upcoming = fixtures.filter((f) => new Date(f.kickoffIso).getTime() > Date.now());

    const enriched = upcoming.map((f) => {
      const israelTs = israelDateAndTime(f.kickoffIso);
      return {
        apiId: f.apiId,
        team1En: f.team1En,
        team2En: f.team2En,
        team1He: f.team1He || null,
        team2He: f.team2He || null,
        team1LogoUrl: f.team1LogoUrl,
        team2LogoUrl: f.team2LogoUrl,
        team1ExternalId: f.team1ExternalId || null,
        team2ExternalId: f.team2ExternalId || null,
        team1Color: f.team1Color || null,
        team2Color: f.team2Color || null,
        kickoffIso: f.kickoffIso,
        // הסיבוב אצל הספק ("מחזור 5", "שלב הבתים"), כשיש
        round: f.round || null,
        date: israelTs.date,
        time: israelTs.time,
        year: israelTs.year
      };
    });

    // משיכת יחסים - כל משחק דורש קריאה נפרדת לספק, לכן מגבילים מקביליות
    // כדי לא להיחסם (365scores חוסם לפי IP על ריבוי בקשות בו-זמנית)
    if (wantOdds) {
      // מי שהספק אמר עליו במפורש שאין לו יחסים. רק false מפורש - שדה
      // חסר אינו "אין", והוא עדיין נבדק
      const skipped = new Set(
        fixtures.filter((f) => f.hasOdds === false).map((f) => f.apiId)
      );
      if (skipped.size > 0) {
        console.log(`💰 [external] ${skipped.size} משחקים ללא יחסים לפי הספק - לא נבדקו`);
      }

      const CONCURRENCY = 4;
      let cursor = 0;
      const workers = Array.from({ length: Math.min(CONCURRENCY, enriched.length) }, async () => {
        while (cursor < enriched.length) {
          const item = enriched[cursor++];

          // הספק מסמן בעצמו למי יש יחסים. דילוג על מי שאין לו חוסך
          // פנייה נפרדת לכל משחק כזה - וזה בדיוק מה שהאט את "טען יחסי
          // ווינר" בליגה שלמה, מול ספק שחוסם על ריבוי בקשות
          if (skipped.has(item.apiId)) {
            item.odds = null;
            continue;
          }

          try {
            item.odds = await activeProvider.api.fetchOddsForFixture(item.apiId, forceRefresh);
          } catch (oddsErr) {
            console.warn(`⚠️ [external] odds failed for ${item.apiId}:`, oddsErr.message);
            item.odds = null;
          }
        }
      });
      await Promise.all(workers);
      const withOdds = enriched.filter((f) => f.odds && (f.odds.homeWin || f.odds.draw || f.odds.awayWin)).length;
      console.log(`💰 [external] odds resolved for ${withOdds}/${enriched.length} fixtures via ${activeProvider.name}`);
    }

    enriched.sort((a, b) => new Date(a.kickoffIso) - new Date(b.kickoffIso));

    res.json({
      league: { _id: league._id, name: league.name, key: league.key },
      provider: activeProvider.name,
      fromDate,
      toDate,
      includeOdds: wantOdds,
      // null כשהכל תקין. כשיש ערך - הוא ההבדל בין "אין משחקים" ל"לא
      // הצלחנו לשאול"
      providerError,
      fixtures: enriched
    });
  } catch (err) {
    console.error('❌ [external/fixtures] error:', err);
    if (err.code === 'API_TOKEN_MISSING') {
      return res.status(503).json({ message: 'הספק לא מוגדר' });
    }
    res.status(500).json({ message: err.message });
  }
});

const { normalizeTeamName, matchesPair, sameTeam, detectOrientation } = require('../utils/teamMatch');
const { flipResult } = require('../services/orientation');

const { sameResult } = require('../services/resultCompare');

// 🔎 גילוי externalId למשחק שלא יובא ממאגר
const discoverExternalId = async (match, providersByName, debugCollector = null) => {
  const dbg = (...args) => { console.log('🔎 [discover]', ...args); if (debugCollector) debugCollector.push(args.join(' ')); };

  if (!match.leagueId) {
    dbg(`match ${match._id}: no leagueId`);
    return null;
  }
  const league = match.leagueId;
  const provider = pickProvider(league);
  if (!provider) {
    dbg(`match ${match._id} (${match.team1} vs ${match.team2}): league "${league.name}" has no provider code`);
    return null;
  }

  // טווח של ±5 ימים סביב המשחק (הורחב מ-3)
  const matchTs = match.fullDate ? new Date(match.fullDate).getTime() : Date.now();
  const fromDate = formatDateForApi(new Date(matchTs - 5 * 86400000));
  const toDate = formatDateForApi(new Date(matchTs + 5 * 86400000));
  dbg(`match ${match._id} (${match.team1} vs ${match.team2}): provider=${provider.name}, window=${fromDate}..${toDate}`);

  try {
    const fixtures = await provider.api.fetchUpcomingFixtures({
      [provider.codeField]: league[provider.codeField],
      fromDate,
      toDate,
      refresh: false,
      includePast: true
    });
    dbg(`got ${fixtures.length} candidates from ${provider.name} (includePast=true)`);

    for (const f of fixtures) {
      const fxTeam1 = f.team1He || f.team1En;
      const fxTeam2 = f.team2He || f.team2En;
      const matched = matchesPair(match.team1, match.team2, fxTeam1, fxTeam2);
      dbg(`  candidate: "${fxTeam1}" vs "${fxTeam2}" (${f.kickoffIso}) → ${matched ? '✓ MATCH' : 'no'}`);
      if (matched) {
        return { externalId: f.apiId, externalProvider: provider.name };
      }
    }
    dbg(`no match found out of ${fixtures.length} candidates`);
  } catch (err) {
    dbg(`failed: ${err.message}`);
  }
  return null;
};

// ⬆️ שדרוג משחק למזהה של 365.
//
// כש-365 לא מחזיר משחקים בטווח המבוקש, הייבוא נופל לספק גיבוי (ESPN וכו')
// ושומר את המזהה שלו. מאותו רגע המשחק תקוע: יחסי ווינר, תובנות וטבלה חיה
// קיימים אך ורק ב-365. הגילוי כאן רץ קודם רק כשלא היה מזהה בכלל, ולכן משחק
// עם מזהה ESPN לא קיבל אף פעם הזדמנות למצוא את התאום שלו ב-365.
//
// pickProvider מעדיף 365 כשלליגה יש מזהה תחרות, ולכן די בלהריץ את הגילוי -
// וההחלפה מתבצעת רק מול התאמה אמיתית של שתי הקבוצות בחלון התאריכים.
const upgradeTo365 = async (match) => {
  if (match.externalId && match.externalProvider === '365scores') return false;

  const league = match.leagueId;
  if (!league || !league.scores365CompetitionId) return false;

  const discovered = await discoverExternalId(match);
  if (!discovered || discovered.externalProvider !== '365scores') return false;

  const from = match.externalProvider || 'ללא מזהה';
  match.externalId = discovered.externalId;
  match.externalProvider = discovered.externalProvider;
  await match.save();
  console.log(`⬆️ [365] ${match.team1} vs ${match.team2}: ${from} → ${discovered.externalId}`);
  return true;
};

// 🆕 סנכרון תוצאות לשבוע - מושך תוצאות מהספקים, מעדכן רק משחקים בלי תוצאה ידנית
router.post('/sync-results/:weekId', requireLeagueManager(fromWeekParam('weekId')), async (req, res) => {
  try {
    const weekId = req.params.weekId;
    const matches = await Match.find({ weekId }).populate('leagueId');
    if (matches.length === 0) {
      return res.json({ message: 'אין משחקים בשבוע הזה', checked: 0, updated: 0 });
    }

    const providersByName = {
      '365scores': scores365Api,
      'football-data.org': footballDataApi,
      'ESPN': espnApi,
      'TheSportsDB': sportsDbApi,
      'SofaScore': sofaScoreApi
    };

    const results = { checked: 0, skippedManual: 0, skippedFuture: 0, skippedNoExternal: 0, discovered: 0, notFinished: 0, alreadyUpToDate: 0, updated: 0, updatedMatchIds: [], flipped: [], errors: [], debug: [] };
    const now = Date.now();

    for (const m of matches) {
      results.checked++;
      const hasResult = m.result && m.result.team1Goals != null && m.result.team2Goals != null;
      // יש תוצאה והיא לא הוזנה אוטומטית - לא נדרוס
      if (hasResult && (!m.resultSource || !m.resultSource.startsWith('auto:'))) {
        results.skippedManual++;
        continue;
      }
      // משחק שעוד לא התחיל - דלג
      if (m.fullDate && new Date(m.fullDate).getTime() > now) {
        results.skippedFuture++;
        continue;
      }
      // אין מזהה חיצוני - ננסה לגלות אוטומטית
      if (!m.externalId || !m.externalProvider) {
        const matchDebug = [];
        const discovered = await discoverExternalId(m, providersByName, matchDebug);
        results.debug.push({ match: `${m.team1} vs ${m.team2}`, date: m.date, lines: matchDebug });
        if (discovered) {
          m.externalId = discovered.externalId;
          m.externalProvider = discovered.externalProvider;
          await m.save();
          results.discovered++;
          console.log(`🔎 [sync] discovered ${m.team1} vs ${m.team2} → ${discovered.externalProvider}/${discovered.externalId}`);
        } else {
          results.skippedNoExternal++;
          continue;
        }
      }
      const provider = providersByName[m.externalProvider];
      if (!provider || typeof provider.fetchResult !== 'function') {
        results.errors.push({ matchId: m._id, reason: `provider ${m.externalProvider} not supported for results` });
        continue;
      }

      try {
        // ESPN דורש hint נוסף
        const hint = m.externalProvider === 'ESPN' ? {
          espnLeagueCode: m.leagueId?.espnLeagueCode,
          dateYmd: m.fullDate ? new Date(m.fullDate).toISOString().slice(0, 10).replace(/-/g, '') : null
        } : null;

        let result = await provider.fetchResult(m.externalId, hint);
        if (!result) {
          results.notFinished++;
          continue;
        }

        // התוצאה מגיעה בסדר של הספק (בית/חוץ), והיא נכנסת ל-team1/team2 שלנו.
        // אם הקבוצות אצלנו בסדר הפוך (למשל אחרי עריכה ידנית), 2-1 היה נכנס
        // כ-1-2 - והניקוד היה מחושב על תוצאה שגויה בלי שום סימן. כשהשמות
        // מזהים בוודאות סדר הפוך, התוצאה מתהפכת; כשאין ודאות - כמו קודם
        if (result.homeName && result.awayName) {
          const orientation = detectOrientation(m.team1, m.team2, result.homeName, result.awayName);
          if (orientation.flipped && orientation.confident) {
            result = flipResult(result);
            results.flipped.push(`${m.team1} - ${m.team2}`);
            console.warn(`🔁 [sync] ${m.team1} - ${m.team2}: אצל הספק ${result.homeName} בבית - התוצאה הוכנסה בסדר שלנו (${result.team1Goals}-${result.team2Goals})`);
          }
        }
        // משחק שהגיע להארכה נספר לפי הגדרת הליגה (90 דקות / משחק מלא)
        const { modeOfWeek, scoringResult } = require('../services/scoringMode');
        const newResult = scoringResult(result, await modeOfWeek(m.weekId));

        // התוצאה כבר זהה למה שבמסד - לא נוגעים ולא מדווחים כעדכון.
        // בלי הבדיקה הזו כל ריצת cron הייתה "מעדכנת" מחדש כל משחק שהסתיים,
        // ומי שקלע בול היה מקבל את אותה התראה שוב כל שעה עד שהשבוע ננעל.
        if (sameResult(m.result, newResult)) {
          results.alreadyUpToDate++;
          continue;
        }

        m.result = newResult;
        m.resultSource = `auto:${m.externalProvider}`;
        m.resultUpdatedAt = new Date();
        await m.save();
        results.updated++;
        results.updatedMatchIds.push(m._id.toString());
      } catch (err) {
        results.errors.push({ matchId: m._id, reason: err.message });
      }
    }

    res.json({ message: `נבדקו ${results.checked}, עודכנו ${results.updated}`, ...results });
  } catch (err) {
    console.error('❌ [sync-results] error:', err);
    res.status(500).json({ message: err.message });
  }
});

// 🔎 חיפוש תחרות ב-365scores לפי שם - כדי לחבר ליגה חדשה למזהה הנכון
// בלי לנחש מספרים. רץ מהשרת, שם יש גישה ל-365.
router.get('/365-competitions', requireAdmin, async (req, res) => {
  try {
    const { query = '', refresh = 'false' } = req.query;
    const result = await scores365Api.searchCompetitions(query, {
      refresh: refresh === 'true' || refresh === '1'
    });
    res.json(result);
  } catch (err) {
    console.error('❌ [external/365-competitions] error:', err);
    res.status(500).json({ message: err.message });
  }
});

// 🔬 בדיקה רב-טווחית - בודק האם ESPN בכלל מחזיק נתונים על הליגה
router.get('/probe/:leagueId', requireAdmin, async (req, res) => {
  try {
    const league = await League.findById(req.params.leagueId);
    if (!league || !league.espnLeagueCode) {
      return res.status(400).json({ message: 'Need ESPN league' });
    }
    const code = league.espnLeagueCode;
    const probes = [
      { label: 'no dates (today)', url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard` },
      { label: 'last 30 days', url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${formatDateForApi(new Date(Date.now() - 30*86400000)).replace(/-/g,'')}-${formatDateForApi(new Date()).replace(/-/g,'')}` },
      { label: 'last 90 days', url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${formatDateForApi(new Date(Date.now() - 90*86400000)).replace(/-/g,'')}-${formatDateForApi(new Date()).replace(/-/g,'')}` },
      { label: 'next 90 days', url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${formatDateForApi(new Date()).replace(/-/g,'')}-${formatDateForApi(new Date(Date.now() + 90*86400000)).replace(/-/g,'')}` },
      { label: 'August 2025 start of season', url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=20250801-20250930` }
    ];
    const results = await Promise.all(probes.map(async (p) => {
      try {
        const r = await fetch(p.url, { headers: { 'User-Agent': 'football-betting-app/1.0' } });
        const j = await r.json().catch(() => null);
        return {
          label: p.label,
          url: p.url,
          status: r.status,
          eventsCount: j?.events?.length || 0,
          firstEventDate: j?.events?.[0]?.date || null,
          lastEventDate: j?.events?.[j?.events?.length - 1]?.date || null
        };
      } catch (e) {
        return { label: p.label, url: p.url, error: e.message };
      }
    }));
    res.json({ league: league.name, espnCode: code, probes: results });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// 🔍 Debug - מחזיר את התגובה הגולמית מהספק כדי לאבחן בעיות
router.get('/debug/:leagueId', requireAdmin, async (req, res) => {
  try {
    const league = await League.findById(req.params.leagueId);
    if (!league) return res.status(404).json({ message: 'הליגה לא נמצאה' });

    const provider = pickProvider(league);
    if (!provider) return res.json({ league: league.name, error: 'no external code' });

    const days = parseInt(req.query.days, 10) || 30;
    const today = new Date();
    const fromDate = formatDateForApi(today);
    const toDate = formatDateForApi(new Date(today.getTime() + days * 24 * 60 * 60 * 1000));

    if (provider.name === 'ESPN') {
      const dates = `${fromDate.replace(/-/g, '')}-${toDate.replace(/-/g, '')}`;
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.espnLeagueCode}/scoreboard?dates=${dates}`;
      const raw = await fetch(url, { headers: { 'User-Agent': 'football-betting-app/1.0' } });
      const status = raw.status;
      const body = await raw.json().catch(() => null);
      return res.json({
        league: league.name,
        provider: provider.name,
        espnCode: league.espnLeagueCode,
        url,
        status,
        eventsCount: body?.events?.length || 0,
        leagueInfoFromEspn: body?.leagues?.[0]?.name || 'no league field',
        season: body?.season || null,
        sampleEvent: body?.events?.[0] || null
      });
    }

    if (provider.name === 'TheSportsDB') {
      const url = `https://www.thesportsdb.com/api/v1/json/3/eventsnextleague.php?id=${league.sportsDbLeagueId}`;
      const raw = await fetch(url);
      const status = raw.status;
      const body = await raw.json().catch(() => null);
      const all = body?.events || [];
      const future = all.filter(e => {
        const ts = e.strTimestamp ? new Date(e.strTimestamp + 'Z').getTime() : null;
        return ts && ts > Date.now();
      });
      return res.json({
        league: league.name,
        provider: provider.name,
        sportsDbLeagueId: league.sportsDbLeagueId,
        url,
        status,
        totalEvents: all.length,
        futureEvents: future.length,
        firstThreeFuture: future.slice(0, 3).map(e => ({
          when: e.strTimestamp,
          home: e.strHomeTeam,
          away: e.strAwayTeam
        }))
      });
    }

    if (provider.name === 'SofaScore') {
      const url = `https://api.sofascore.com/api/v1/unique-tournament/${league.sofaScoreTournamentId}/seasons`;
      const raw = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          'Referer': 'https://www.sofascore.com/'
        }
      });
      return res.json({
        league: league.name,
        provider: provider.name,
        sofaScoreTournamentId: league.sofaScoreTournamentId,
        url,
        status: raw.status,
        body: await raw.json().catch(() => null)
      });
    }

    if (provider.name === 'football-data.org') {
      const url = `https://api.football-data.org/v4/competitions/${league.footballDataCode}/matches?dateFrom=${fromDate}&dateTo=${toDate}`;
      const raw = await fetch(url, { headers: { 'X-Auth-Token': process.env.FOOTBALL_DATA_TOKEN || '' } });
      const status = raw.status;
      const body = await raw.json().catch(() => null);
      return res.json({
        league: league.name,
        provider: provider.name,
        footballDataCode: league.footballDataCode,
        url,
        status,
        matchesCount: body?.matches?.length || 0,
        sampleMatch: body?.matches?.[0] || null,
        rawError: body?.message || null
      });
    }
  } catch (err) {
    res.status(500).json({ message: err.message, stack: err.stack });
  }
});

// 📺 רענון ערוצי שידור לשבוע (בלי לחכות לסבב האוטומטי של כל שלוש שעות)
router.post('/sync-tv/:weekId', requireLeagueManager(fromWeekParam('weekId')), async (req, res) => {
  try {
    res.json(await syncWeekTv(req.params.weekId));
  } catch (err) {
    console.error('📺 [TV] week sync failed:', err.message);
    res.status(500).json({ message: err.message });
  }
});

// 💰 רענון יחסי ווינר לשבוע קיים
// ווינר מפרסם יחסים רק למחזור הקרוב, לכן שבוע שיובא מראש יקבל יחסים רק
// כשמריצים את זה שוב קרוב למשחקים
router.post('/sync-odds/:weekId', requireLeagueManager(fromWeekParam('weekId')), async (req, res) => {
  try {
    const matches = await Match.find({ weekId: req.params.weekId }).populate('leagueId');
    if (matches.length === 0) {
      return res.json({ message: 'אין משחקים בשבוע הזה', checked: 0, updated: 0 });
    }

    const summary = { checked: matches.length, updated: 0, unchanged: 0, noOdds: 0, noExternal: 0, details: [] };

    // איתור/שדרוג מזהה 365 - סדרתי, כדי לא להציף את הספק. משחק שיובא דרך
    // ספק גיבוי מקבל כאן הזדמנות לעבור ל-365, שרק בו יש יחסים
    let upgraded = 0;
    for (const m of matches) {
      if (await upgradeTo365(m)) upgraded++;
    }
    summary.upgradedTo365 = upgraded;

    const targets = matches.filter((m) => m.externalId && m.externalProvider === '365scores');
    summary.noExternal = matches.length - targets.length;

    // משיכה במקביליות מוגבלת כדי לא להיחסם
    const CONCURRENCY = 4;
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, targets.length) }, async () => {
      while (cursor < targets.length) {
        const m = targets[cursor++];
        try {
          const odds = await scores365Api.fetchOddsForFixture(m.externalId, true);
          const label = `${m.team1} - ${m.team2}`;
          if (!odds || (!odds.homeWin && !odds.draw && !odds.awayWin)) {
            summary.noOdds++;
            summary.details.push({ match: label, status: 'אין יחסים בווינר עדיין' });
            continue;
          }
          const before = m.odds || {};
          const same = before.homeWin === odds.homeWin && before.draw === odds.draw && before.awayWin === odds.awayWin;
          if (same) {
            summary.unchanged++;
            summary.details.push({ match: label, status: 'ללא שינוי', odds });
            continue;
          }
          m.odds = odds;
          await m.save();
          summary.updated++;
          summary.details.push({ match: label, status: 'עודכן', odds });
        } catch (err) {
          summary.details.push({ match: `${m.team1} - ${m.team2}`, status: `שגיאה: ${err.message}` });
        }
      }
    });
    await Promise.all(workers);

    console.log(`💰 [sync-odds] week ${req.params.weekId}: updated ${summary.updated}/${summary.checked}`);
    res.json(summary);
  } catch (err) {
    console.error('❌ [external/sync-odds] error:', err);
    res.status(500).json({ message: err.message });
  }
});

// הסתברות משתמעת מיחסים (כמו ב-scores365Api), ליחסים שנשמרו אצלנו
const impliedFromOdds = (o) => {
  if (!o || !o.homeWin || !o.draw || !o.awayWin) return null;
  const h = 1 / o.homeWin, d = 1 / o.draw, a = 1 / o.awayWin, t = h + d + a;
  return { home: Math.round((h / t) * 100), draw: Math.round((d / t) * 100), away: Math.round((a / t) * 100) };
};

// 📊 תובנות טרום-משחק לקבלת החלטה (כושר, טבלה, ראש בראש, יחסי ווינר)
// מקור: 365scores בלבד - שאר הספקים לא מספקים את הנתונים האלה
router.get('/insights/:matchId', async (req, res) => {
  try {
    const { refresh = 'false' } = req.query;
    const forceRefresh = refresh === 'true' || refresh === '1';

    const match = await Match.findById(req.params.matchId).populate('leagueId');
    const { matchInScope } = require('../services/leagueScope');
    if (!match || !(await matchInScope(req, req.params.matchId))) return res.status(404).json({ message: 'המשחק לא נמצא' });

    // אין מזהה של 365 - ננסה לאתר ולשמור (עלות חד-פעמית). מכסה גם משחק
    // שאין לו מזהה כלל וגם משחק שיובא דרך ספק גיבוי
    await upgradeTo365(match);

    if (!match.externalId || match.externalProvider !== '365scores') {
      // הגענו לכאן רק אחרי שניסינו לאתר את המשחק ב-365 ולא מצאנו.
      // שם הליגה נכנס להודעה כי הוא מה שצריך לתקן, ובלעדיו ההודעה מתארת
      // מצב אבל לא אומרת על מה ללחוץ
      const leagueName = match.leagueId?.name || 'הליגה';
      return res.status(404).json({
        message: 'אין נתונים סטטיסטיים למשחק הזה',
        reason: match.leagueId?.scores365CompetitionId
          ? `לא נמצאה התאמה ב-365scores למשחק הזה (${leagueName})`
          : `ל"${leagueName}" אין מזהה 365scores, ורק משם מגיעות הסטטיסטיקות. אפשר להשלים בניהול ליגות ← עריכה ← חיפוש תחרות ב-365scores`
      });
    }

    const insights = await scores365Api.fetchTeamInsights(match.externalId, { refresh: forceRefresh });
    if (!insights) return res.status(404).json({ message: 'לא הוחזרו נתונים מ-365scores' });

    // סדר הקבוצות אצלנו מול 365 - במשחקים שנוספו ידנית הוא עלול להיות הפוך
    const orientation = detectOrientation(
      match.team1, match.team2, insights.home?.name, insights.away?.name
    );
    if (!orientation.confident) {
      console.warn(
        `⚠️ [insights] לא ניתן לקבוע כיוון: "${match.team1}"/"${match.team2}" ` +
        `מול "${insights.home?.name}"/"${insights.away?.name}" - מוצג בסדר הטבעי`
      );
    }

    // ווינר מורידים את היחסים כשהמשחק מתחיל. אם נשמרו יחסים על המשחק אצלנו
    // (סנכרון יחסים) - מציגים אותם, כדי שבזמן המשחק ואחריו עדיין רואים
    // על מה הימרו
    let odds = insights.odds;
    let oddsSaved = false;
    if (!odds && match.odds && (match.odds.homeWin || match.odds.draw || match.odds.awayWin)) {
      odds = orientation.flipped
        ? { homeWin: match.odds.awayWin, draw: match.odds.draw, awayWin: match.odds.homeWin }
        : { homeWin: match.odds.homeWin, draw: match.odds.draw, awayWin: match.odds.awayWin };
      oddsSaved = true;
    }

    // התחזית = מה ש-McCannkey 🐒 מהמר: התוצאה הכי משתלמת לפי שיטת הניקוד של
    // המשחק (עם יחסים - לפי היחסים), מאותו צפי שערים ובאותו חישוב בדיוק
    // (services/mccannkey.js). אם הוא כבר הימר על המשחק - ההימור שלו עצמו,
    // כדי שלא יהיה פער בגלל נתונים שהתעדכנו מאז
    let prediction = insights.prediction;
    if (prediction) {
      const { pickForScoring } = require('../services/matchPredictor');
      const mo = match.odds;
      const hasMo = Boolean(mo && (mo.homeWin || mo.draw || mo.awayWin));
      const odds365 = hasMo ? (orientation.flipped ? { homeWin: mo.awayWin, draw: mo.draw, awayWin: mo.homeWin } : mo) : null;
      const best = pickForScoring(prediction.expectedHome, prediction.expectedAway, odds365);
      if (best) prediction = { ...prediction, suggestedHome: best.home, suggestedAway: best.away, scoringOdds: hasMo };
      try {
        const bot = await require('../models/User').findOne({ role: 'bot' }, '_id').lean();
        const botBet = bot && await require('../models/Bet').findOne({ userId: bot._id, matchId: match._id }, 'prediction').lean();
        const bp = botBet && botBet.prediction;
        if (bp && bp.team1Goals != null && bp.team2Goals != null) {
          // ההימור בכיוון שלנו (team1 - team2), התחזית בכיוון של 365
          prediction = {
            ...prediction,
            suggestedHome: orientation.flipped ? bp.team2Goals : bp.team1Goals,
            suggestedAway: orientation.flipped ? bp.team1Goals : bp.team2Goals,
            fromBot: true
          };
        }
      } catch (e) { /* בלי ההימור שלו - החישוב למעלה זהה */ }
    }

    res.json({
      matchId: match._id,
      team1: match.team1,
      team2: match.team2,
      flipped: orientation.flipped,
      orientationConfident: orientation.confident,
      ...insights,
      odds,
      oddsSaved,
      impliedProbabilities: oddsSaved ? impliedFromOdds(odds) : insights.impliedProbabilities,
      prediction
    });
  } catch (err) {
    console.error('❌ [external/insights] error:', err);
    res.status(500).json({ message: err.message });
  }
});

// 🧩 נתונים מורחבים למשחק (פצועים, הרכב, שחקני מפתח, הצבעת קהל, טרנדים, שופט).
// מוצג רק למי שהפעיל "נתונים מורחבים" בהגדרות; הכיוון כמו בתובנות הרגילות
router.get('/insights/:matchId/extended', async (req, res) => {
  try {
    const match = await Match.findById(req.params.matchId);
    const { matchInScope } = require('../services/leagueScope');
    if (!match || !(await matchInScope(req, req.params.matchId))) return res.status(404).json({ message: 'המשחק לא נמצא' });
    if (!match.externalId) return res.status(404).json({ message: 'למשחק אין מזהה 365' });
    const data = await scores365Api.fetchExtendedInsights(match.externalId);
    if (!data) return res.status(404).json({ message: 'לא הוחזרו נתונים מ-365scores' });
    const orientation = detectOrientation(match.team1, match.team2, data.home?.name, data.away?.name);
    res.json({ matchId: match._id, flipped: orientation.flipped, ...data });
  } catch (err) {
    console.error('❌ [external/insights/extended] error:', err);
    res.status(500).json({ message: err.message });
  }
});

// 🔴 טבלה חיה - הדירוג השבועי כפי שהיה נראה אילו הכל היה נגמר עכשיו.
//
// מה שמעניין כאן אינו הניקוד אלא התנועה: ההפרש בין הדירוג לפי מה שכבר
// סגור לבין הדירוג כולל המשחקים שמתנהלים ברגע זה. שער אחד במגרש מזיז
// שורות על המסך.
router.get('/live-table/:weekId', async (req, res) => {
  try {
    const weekId = req.params.weekId;
    const User = require('../models/User');
    const Bet = require('../models/Bet');
    const MonthExclusion = require('../models/MonthExclusion');
    const Week = require('../models/Week');
    const { buildLiveTable } = require('../services/liveTable');

    const { weekInScope, playersFilter } = require('../services/leagueScope');
    const week = await weekInScope(req, weekId);
    if (!week) return res.status(404).json({ message: 'השבוע לא נמצא' });

    // השחקנים - של הליגה של השבוע (גם כשמנהל ראשי מסתכל בלי ליגה נבחרת)
    const playersQ = week.privateLeagueId
      ? await playersFilter({ league: { id: week.privateLeagueId, all: false } })
      : { role: { $nin: ['admin', 'bot'] } };
    const [matches, players, bets, exclusions] = await Promise.all([
      Match.find({ weekId }, 'team1 team2 result odds externalId fullDate liveSnapshot').lean(),
      User.find(playersQ, 'name').lean(),
      Bet.find({ weekId }, 'userId matchId prediction extraTime').lean(),
      MonthExclusion.find({ month: week.month, season: week.season, ...(week.privateLeagueId ? { privateLeagueId: week.privateLeagueId } : {}) }, 'userId').lean()
    ]);

    // מוחרגים מהחודש אינם בתחרות השבוע הזה, בדיוק כמו בטבלה הרגילה
    const excluded = new Set(exclusions.map((e) => String(e.userId)));
    const inPlay = players.filter((p) => !excluded.has(String(p._id)));

    const { modeOfWeek, applyRegulation } = require('../services/scoringMode');
    const live = applyRegulation(await liveScores.getLiveForWeek(weekId, matches), matches, await modeOfWeek(weekId));
    const LR = require('../services/leagueRules');
    const table = buildLiveTable(inPlay, matches, LR.markBoosts(bets, await LR.boostKeys(weekId)), live, await LR.rulesOfWeek(week));

    res.json({
      weekId,
      weekName: week.name,
      ...table,
      at: new Date()
    });
  } catch (err) {
    console.error('❌ [external/live-table] error:', err.message);
    // הטבלה החיה היא תוספת ולא תלות: כישלון לא אמור לשבור את מסך הטבלה
    res.json({ rows: [], liveMatches: 0, pendingMatches: 0, error: true });
  }
});

// 🎬 שידורים חוזרים: השערים של כל משחקי השבוע שהתחילו (services/goalReplays.js).
// תוספת בלבד - תקלה מחזירה ריק והכפתורים פשוט לא מופיעים
router.get('/goals/:weekId', requireUser, async (req, res) => {
  try {
    const { weekInScope } = require('../services/leagueScope');
    if (!(await weekInScope(req, req.params.weekId, '_id privateLeagueId'))) return res.json({});
    const matches = await Match.find({ weekId: req.params.weekId }, 'externalId externalProvider fullDate team1 team2').lean();
    res.json(await require('../services/goalReplays').replaysForMatches(matches.filter((m) => !m.externalProvider || m.externalProvider === '365scores')));
  } catch (err) {
    console.error('❌ [external/goals] error:', err.message);
    res.json({});
  }
});

// 🔴 מצב חי - תוצאות ודקת משחק לשבוע. פתוח לשחקנים, קריאה בלבד.
//
// התשובה נשמרת בזיכרון לזמן קצר, ולכן כמה שחקנים שמסתכלים במקביל
// מתורגמים לבקשה אחת ל-365, לא לבקשה לכל אחד.
router.get('/live/:weekId', async (req, res) => {
  try {
    const { weekInScope } = require('../services/leagueScope');
    if (!(await weekInScope(req, req.params.weekId, '_id privateLeagueId'))) return res.json({ games: [], live: false });
    // השמות נחוצים לזיהוי משחק שאצלנו בסדר הפוך מזה של 365
    const matches = await Match.find({ weekId: req.params.weekId }, 'externalId fullDate team1 team2 liveSnapshot');
    if (matches.length === 0) return res.json({ games: [], live: false });

    const { modeOfWeek, applyRegulation } = require('../services/scoringMode');
    const games = applyRegulation(await liveScores.getLiveForWeek(req.params.weekId, matches), matches, await modeOfWeek(req.params.weekId));
    res.json({
      games,
      live: games.some((g) => g.status === 'live'),
      at: new Date()
    });
  } catch (err) {
    console.error('❌ [external/live] error:', err.message);
    // מצב חי הוא תוספת, לא תלות: כישלון לא אמור לשבור את מסך ההימורים
    res.json({ games: [], live: false, error: true });
  }
});

module.exports = router;
