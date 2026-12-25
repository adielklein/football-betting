// ⏳ הימור הארכה: על אילו משחקים הוא אפשרי, ומה התוצאה האמיתית של 90 הדקות.
//
// משחק מתאים רק כשתיקו אחרי 90 דקות באמת מוביל להארכה. שלושה תנאים, כולם
// לפי 365:
//   1. שלב נוקאאוט: לשלב אין טבלה (gameStageHasTable), ושמו שם של נוקאאוט
//   2. בתחרות (ובשלב) הזה יש הארכה, ולא ישר פנדלים
//   3. משחק יחיד, או גומלין שהמשחק הראשון שלו נגמר בתיקו. במשחק ראשון אין
//      הארכה, ובגומלין אחרי ניצחון תיקו פשוט מכריע
// המנהל יכול לדרוס את הזיהוי (match.et.override).

// נבדק מול משחקי 2026 ב-365: 572 ליגת האלופות, 573 הליגה האירופית, 7685
// קונפרנס, 332 מוקדמות האלופות, 5930 מונדיאל, 8 הגביע האנגלי, 49 גביע המדינה,
// 623 אלופות אסיה. 37 הגביע הצרפתי - ישר לפנדלים. כל השאר נלמד מהתוצאות
const KNOWN = new Map([[572, true], [573, true], [7685, true], [332, true], [5930, true], [8, true], [49, true], [623, true], [37, false]]);

const KNOCKOUT_NAME = /גמר|האחרונות|פלייאוף|סיבוב|מוקדמות|מקום שלישי|final|round of|play-?off/i;
const STAGE_ET = 10;
const STAGE_PENS = 11;

const isKnockout = (game) => game?.gameStageHasTable === false
  && KNOCKOUT_NAME.test(`${game.stageName || ''} ${game.competitionDisplayName || ''}`);

// תוצאת המשחק הראשון, לפי הסכום המצטבר שעל הגומלין. לפני הפתיחה הסכום הוא
// המשחק הראשון לבדו; אם כבר משחקים - פחות השערים של היום. null = לא ידוע
const firstLegOf = (game) => {
  const h = game?.homeCompetitor, a = game?.awayCompetitor;
  if (h?.aggregatedScore == null || a?.aggregatedScore == null || h.aggregatedScore < 0 || a.aggregatedScore < 0) return null;
  return { home: h.aggregatedScore - Math.max(0, h.score || 0), away: a.aggregatedScore - Math.max(0, a.score || 0) };
};

// 365 לפעמים לא מסמן שמשחק הוא חלק משניים. אם אותן קבוצות נפגשות שוב באותה
// תחרות בטווח של חודש - משלימים את הסימון מתוך others (המשחקים של התחרות)
const PAIR_DAYS = 30;
const withLeg = (game, others = []) => {
  if (!game || game.legNum) return game;
  const h = game.homeCompetitor?.id, a = game.awayCompetitor?.id, at = Date.parse(game.startTime);
  const other = others.find((x) => x && x.id !== game.id && Math.abs(Date.parse(x.startTime) - at) <= PAIR_DAYS * 864e5
    && ((x.homeCompetitor?.id === h && x.awayCompetitor?.id === a) || (x.homeCompetitor?.id === a && x.awayCompetitor?.id === h)));
  if (!other) return game;
  if (Date.parse(other.startTime) > at) return { ...game, legNum: 1 };
  const goals = (id) => (other.homeCompetitor.id === id ? other.homeCompetitor : other.awayCompetitor).score;
  if (!(goals(h) >= 0) || !(goals(a) >= 0)) return { ...game, legNum: 2 };
  return { ...game, legNum: 2, homeCompetitor: { aggregatedScore: goals(h), ...game.homeCompetitor }, awayCompetitor: { aggregatedScore: goals(a), ...game.awayCompetitor } };
};

// competitionHasEt: true / false / null (לא ידוע). מחזיר { auto, reason }
const classify = (game, competitionHasEt) => {
  if (!game) return { auto: null, reason: 'אין נתונים מ-365' };
  if (!isKnockout(game)) return { auto: false, reason: 'לא שלב נוקאאוט' };
  if (Number(game.legNum) === 1) return { auto: false, reason: 'משחק ראשון מתוך שניים' };
  if (competitionHasEt === false) return { auto: false, reason: 'בשלב הזה אין הארכה, ישר פנדלים' };
  if (competitionHasEt == null) return { auto: null, reason: 'לא ידוע אם יש הארכה בתחרות הזו' };
  if (Number(game.legNum) === 2) {
    const first = firstLegOf(game);
    if (!first) return { auto: null, reason: 'תוצאת המשחק הראשון עוד לא ידועה' };
    if (first.home !== first.away) return { auto: false, reason: 'גומלין, והמשחק הראשון לא נגמר בתיקו' };
    return { auto: true, reason: 'גומלין אחרי תיקו' };
  }
  return { auto: true, reason: 'נוקאאוט, משחק יחיד' };
};

// האם בתחרות יש הארכה, לפי משחקים שהסתיימו: "לאחר הארכה" - כן. "לאחר פנדלים" -
// לפי זה שהיה בו שלב הארכה. קודם אותו שלב; אם אין ממנו ראיה - כל התחרות, ורק
// כשהיא חד-משמעית. deps: results(id) ו-stages(gameId)
const learnCompetition = async (competitionId, stageName, { results, stages }) => {
  if (KNOWN.has(Number(competitionId))) return KNOWN.get(Number(competitionId));
  const games = (await results(competitionId)) || [];
  const evidence = async (list) => {
    let yes = list.some((g) => /הארכה/.test(g.statusText || ''));
    let no = false;
    for (const g of list.filter((x) => /פנדל/.test(x.statusText || '')).slice(0, 3)) {
      const st = await stages(g.id);
      if (!Array.isArray(st) || !st.length) continue;
      if (st.some((s) => s.id === STAGE_ET)) yes = true; else no = true;
    }
    if (yes === no) return null; // אין ראיה, או ראיות סותרות
    return yes;
  };
  const same = stageName ? await evidence(games.filter((g) => g.stageName === stageName)) : null;
  return same != null ? same : evidence(games);
};

// האם מוצג הימור הארכה על המשחק: מה שהמנהל קבע, ואם לא קבע - הזיהוי
const isEligible = (match) => {
  const et = match?.et;
  if (!et) return false;
  return et.override === true || et.override === false ? et.override : et.auto === true;
};

// תוצאת 90 הדקות של משחק שהגיע להארכה. השדה "סוף 90 דקות" של 365 לפעמים
// נדרס בתוצאת הסיום, ולכן סופרים שערים לפי השלב שבו נכבשו (לא לפי הדקה: שער
// בתוספת הזמן רשום בשלב 90 הדקות גם ב-90+18). משתמשים בזה רק כשרשימת השערים
// מסתכמת בדיוק בתוצאה בסוף ההארכה. unsure = צריך שהמנהל יבדוק
const regulationScore = (game, stage90, stageET) => {
  const home = game?.homeCompetitor?.id, away = game?.awayCompetitor?.id;
  const goals = (game?.events || []).filter((e) => e?.eventType?.id === 1 && e.stageId !== STAGE_PENS);
  const count = (id, list) => list.filter((e) => e.competitorId === id).length;
  const complete = home != null && goals.every((e) => e.stageId != null)
    && count(home, goals) === Math.round(stageET.homeCompetitorScore)
    && count(away, goals) === Math.round(stageET.awayCompetitorScore);
  if (complete) {
    const reg = goals.filter((e) => e.stageId !== STAGE_ET);
    return { team1Goals: count(home, reg), team2Goals: count(away, reg), unsure: false };
  }
  const t1 = stage90?.homeCompetitorScore, t2 = stage90?.awayCompetitorScore;
  // בלי תיקו אחרי 90 אין הארכה, אלא אם זה גומלין
  return { team1Goals: t1, team2Goals: t2, unsure: t1 == null || (t1 !== t2 && Number(game?.legNum) !== 2) };
};

const num = (v) => (Number.isInteger(v) && v >= 0 && v <= 20 ? v : null);

// ניחוש להארכה שמתאים להימור: רק על תיקו, ושערים לא יכולים לרדת
const validGuess = (prediction, guess) => {
  if (!prediction || !guess || prediction.team1Goals == null) return false;
  const a = num(guess.team1Goals), b = num(guess.team2Goals);
  return a != null && b != null && prediction.team1Goals === prediction.team2Goals
    && a >= prediction.team1Goals && b >= prediction.team2Goals;
};

module.exports = { KNOWN, isKnockout, withLeg, firstLegOf, classify, learnCompetition, isEligible, regulationScore, validGuess };
