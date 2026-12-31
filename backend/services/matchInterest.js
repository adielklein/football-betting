// "איזה משחקים מעניינים יש ב-7 הימים הקרובים?" - הכלי upcoming_matches של
// רובוגול (routes/agent.js). הדירוג נעשה כאן ולא במודל: המודל מכיר קבוצות
// גדולות מהזיכרון, אבל לא יודע מי בצמרת השנה, מה משודר ומה המנהל אוהב.
//
// שני ציונים לכל משחק:
//   general  - כמה המשחק מעניין בכלל: גודל הקבוצות (מדד הפופולריות של 365),
//              דרבי / יריבות, המצב בטבלה, שלב הגביע, וכמה הוא צמוד ביחסים
//   personal - כמה הוא מתאים למי ששואל: מה שהוא אמר שהוא אוהב, הקבוצה של
//              ערכת הנושא, והקבוצות והתחרויות שהוא בוחר לשבועות שלו

const { sameTeam } = require('../utils/teamMatch');

const TZ = 'Asia/Jerusalem';
const DAY = 24 * 3600 * 1000;
const ISRAEL = 6; // countryId אצל 365
// המדד של 365 עולמי: מכבי תל אביב 2,673 מול 61,013 של סיטי. לקהל ישראלי
// הקבוצות הגדולות כאן שוות בערך לגדולות באירופה
const ISRAEL_FACTOR = 15;

// יריבויות לפי מזהי הקבוצות ב-365 (השמות משתנים בכתיב, המזהים לא)
const RIVALRIES = [
  // ישראל
  [566, 567, 'דרבי תל אביב'], [562, 575, 'דרבי חיפה'], [559, 614, 'דרבי ירושלים'], [564, 571, 'דרבי פתח תקווה'],
  [566, 562, 'קלאסיקו ישראלי'], [559, 567, 'יריבות גדולה'], [566, 559, 'יריבות גדולה'], [566, 579, 'יריבות גדולה'],
  [562, 559, 'יריבות גדולה'], [562, 579, 'יריבות גדולה'], [559, 561, 'משחק טעון'],
  // אנגליה
  [105, 110, 'דרבי מנצ\'סטר'], [107, 108, 'דרבי מרסיסייד'], [104, 114, 'דרבי צפון לונדון'], [105, 108, 'היריבות הגדולה באנגליה'],
  [104, 105, 'יריבות גדולה'], [104, 106, 'דרבי לונדוני'], [106, 114, 'דרבי לונדוני'], [106, 120, 'דרבי מערב לונדון'],
  [108, 110, 'יריבות גדולה'], [104, 110, 'יריבות גדולה'], [116, 117, 'דרבי טיין-ויר'], [105, 36, 'דרבי הוורדים'], [38, 10, 'דרבי M23'],
  // ספרד
  [131, 132, 'אל קלאסיקו'], [131, 134, 'דרבי מדריד'], [132, 134, 'יריבות גדולה'], [135, 146, 'דרבי סביליה'],
  [144, 154, 'דרבי הבאסקים'], [132, 136, 'דרבי ברצלונה'], [139, 150, 'דרבי ולנסיה'], [139, 133, 'דרבי אזורי'],
  // איטליה
  [224, 227, 'דרבי מילאנו'], [225, 236, 'דרבי רומא'], [226, 235, 'דרבי טורינו'], [224, 226, 'דרבי ד\'איטליה'],
  [226, 227, 'יריבות גדולה'], [225, 234, 'דרבי השמש'], [226, 234, 'יריבות גדולה'],
  // גרמניה
  [331, 341, 'דר קלאסיקר'], [341, 335, 'דרבי הרוהר'], [334, 332, 'דרבי הצפון'], [349, 350, 'דרבי הריין'],
  // צרפת
  [480, 469, 'לה קלאסיק'], [469, 465, 'יריבות גדולה'], [478, 481, 'דרבי הצפון']
];
const rivalryKey = (a, b) => [Number(a), Number(b)].sort((x, y) => x - y).join('-');
const RIVALRY = new Map(RIVALRIES.map(([a, b, name]) => [rivalryKey(a, b), name]));

// חשיבות התחרות עצמה (מזהי 365)
const COMP_BONUS = { 572: 10, 573: 4, 7685: 2, 6818: 20 };

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const fame = (t) => {
  const pop = (Number(t.popularity) || 0) * (t.countryId === ISRAEL ? ISRAEL_FACTOR : 1);
  return pop > 1000 ? clamp01(Math.log10(pop / 1000) / Math.log10(60)) : 0;
};

const STAGES = [
  [/חצי\s*(ה)?גמר/, 22, 'חצי גמר'], [/רבע\s*(ה)?גמר/, 14, 'רבע גמר'], [/שמינית\s*(ה)?גמר/, 8, 'שמינית גמר'],
  [/(^|[\s-])(ה)?גמר(\s|$)/, 32, 'גמר']
];
const stageOf = (f) => {
  const text = `${f.stage || ''} ${f.round || ''} ${f.leagueName || ''}`;
  const hit = STAGES.find(([re]) => re.test(text));
  return hit ? { bonus: hit[1], name: hit[2] } : null;
};

// ── ציון כללי ────────────────────────────────────────────────────
// f: { competitionId, home: { id, name, popularity, countryId, mainCompetitionId }, away, round, stage, leagueName, odds }
// tables: Map(competitionId -> Map(teamId -> { position, points, played, size }))
function generalScore(f, tables = new Map()) {
  const why = [];
  const a = fame(f.home); const b = fame(f.away);
  let score = 45 * Math.min(a, b) + 20 * Math.max(a, b);
  if (Math.min(a, b) >= 0.75) why.push('שתי קבוצות גדולות');

  const rivalry = RIVALRY.get(rivalryKey(f.home.id, f.away.id));
  if (rivalry) { score += 20; why.push(rivalry); }

  const stage = stageOf(f);
  if (stage) { score += stage.bonus; why.push(stage.name); }
  score += COMP_BONUS[f.competitionId] || 0;
  if ([f.home.name, f.away.name].includes('ישראל')) { score += 30; why.push('הנבחרת שלנו'); }

  // הטבלה: של התחרות עצמה, ובגביע - של הליגה המשותפת (הפועל נגד מכבי בגביע
  // הן גם מקום 2 נגד 1). רק אחרי שהיא כבר אומרת משהו
  const shared = f.home.mainCompetitionId === f.away.mainCompetitionId ? f.home.mainCompetitionId : null;
  const table = [f.competitionId, shared].map((id) => tables.get(id)).find((t) => t?.get(f.home.id) && t?.get(f.away.id));
  const h = table?.get(f.home.id); const w = table?.get(f.away.id);
  if (h && w && Math.min(h.played, w.played) >= 5) {
    const worst = Math.max(h.position, w.position);
    const best = Math.min(h.position, w.position);
    const bottom = h.size >= 12 && h.size <= 24 && Math.min(h.played, w.played) >= 10;
    score += 8 * (1 - ((h.position + w.position) / 2 - 1) / Math.max(1, h.size - 1));
    if (worst <= 4) { score += 14; why.push(`קרב צמרת: מקום ${h.position} נגד מקום ${w.position}`); }
    else if (worst <= 6) { score += 8; why.push(`משחק על הצמרת: מקום ${h.position} נגד מקום ${w.position}`); }
    else if (bottom && best > h.size - 4) { score += 5; why.push(`קרב תחתית: מקום ${h.position} נגד מקום ${w.position}`); }
    else {
      const [lead, other] = h.position < w.position ? [f.home, f.away] : [f.away, f.home];
      if (best === 1) why.push(`${lead.name} מוליכה את הטבלה`);
      else if (best <= 4) why.push(`${lead.name} במקום ${best}, רודפת אחרי הפסגה`);
      if (bottom && worst > h.size - 3) why.push(`${other.name} במקום ${worst} ונלחמת לצאת מהתחתית`);
    }
  }
  const o = f.odds;
  if (o?.homeWin && o?.awayWin && Math.min(o.homeWin, o.awayWin) >= 2.2) { score += 6; why.push('צמוד לפי היחסים'); }
  if (!why.length && Math.max(a, b) >= 0.75) why.push(`${(a >= b ? f.home : f.away).name} היא מהקבוצות הפופולריות בעולם`);
  return { score: Math.round(score), why };
}
const levelOf = (score) => (score >= 65 ? 'חובה' : score >= 45 ? 'מעניין מאוד' : score >= 30 ? 'מעניין' : 'שגרתי');

// ── העדפות ───────────────────────────────────────────────────────
// matches: המשחקים של השבועות האחרונים בליגה. נספר בכמה שבועות הקבוצה (או
// התחרות) נבחרה, ולא בכמה משחקים - שבוע עמוס לא שווה יותר
const MIN_WEEKS = 3;
const MIN_SHARE = 0.25;
function habitsOf(matches, competitionIdOf) {
  const weeks = new Set(matches.map((m) => String(m.weekId)));
  const teams = new Map(); const comps = new Map();
  const add = (map, key, week, name) => {
    if (!key) return;
    const x = map.get(key) || { name, weeks: new Set() };
    x.weeks.add(String(week));
    map.set(key, x);
  };
  // משחק ישן בלי מזהה קבוצה: המזהה מושלם לפי שם זהה במשחק אחר
  const idByName = new Map();
  for (const m of matches) {
    if (m.team1ExternalId) idByName.set(m.team1, String(m.team1ExternalId));
    if (m.team2ExternalId) idByName.set(m.team2, String(m.team2ExternalId));
  }
  for (const m of matches) {
    add(teams, String(m.team1ExternalId || idByName.get(m.team1) || m.team1), m.weekId, m.team1);
    add(teams, String(m.team2ExternalId || idByName.get(m.team2) || m.team2), m.weekId, m.team2);
    const c = competitionIdOf(m);
    if (c) add(comps, Number(c), m.weekId, null);
  }
  const keep = (map) => new Map([...map]
    .map(([k, x]) => [k, { name: x.name, count: x.weeks.size, share: x.weeks.size / (weeks.size || 1) }])
    .filter(([, x]) => x.count >= MIN_WEEKS && x.share >= MIN_SHARE)
    .sort((p, q) => q[1].count - p[1].count));
  return { weeks: weeks.size, teams: keep(teams), comps: keep(comps) };
}

const hits = (pref, f) => sameTeam(pref, f.home.name) || sameTeam(pref, f.away.name);
const hitsComp = (pref, f) => [f.competition, f.leagueName].some((n) => sameTeam(pref, n));

// prefs: { like: [], dislike: [], teams: [קבוצות מערכת הנושא], habits }
function personalScore(f, prefs) {
  const why = [];
  let score = 0;
  for (const p of prefs.like || []) {
    if (hits(p, f)) { score += 45; why.push(`אמרת שאתה אוהב ${p}`); } else if (hitsComp(p, f)) { score += 20; why.push(`אמרת שאתה אוהב ${p}`); }
  }
  for (const t of prefs.teams || []) if (hits(t, f)) { score += 40; why.push(`${t} - הקבוצה של ערכת הנושא שלך`); }
  const { habits } = prefs;
  if (habits) {
    const picked = [f.home, f.away].map((t) => habits.teams.get(String(t.id)) || [...habits.teams.values()].find((x) => x.name === t.name)).filter(Boolean);
    // הקבוצה האהובה מביניהן קובעת: שתי בחירות אגביות לא שוות אחת קבועה
    picked.sort((x, y) => y.share - x.share).forEach((x, i) => { score += Math.round((i ? 10 : 40) * x.share); });
    for (const x of picked) { why.push(`בחרת את ${x.name} ב-${x.count} מ-${habits.weeks} השבועות האחרונים`); }
    // תחרות אהובה מחזקת משחק, אבל לבדה היא לא סיבה: היא הייתה מסמנת חצי מהלוח
    const c = habits.comps.get(Number(f.competitionId));
    if (c) score += Math.round(8 * c.share);
  }
  for (const p of prefs.dislike || []) if (hits(p, f) || hitsComp(p, f)) { score -= 60; why.push(`אמרת שפחות מעניין אותך ${p}`); }
  return { score, why };
}

// ── דירוג ────────────────────────────────────────────────────────
const MIN_PERSONAL = 8;
function rank(fixtures, { tables, prefs, topN = 8, mineN = 6 } = {}) {
  const rows = fixtures.map((f) => {
    const g = generalScore(f, tables);
    const p = personalScore(f, prefs || {});
    return { f, general: g.score, why: g.why, personal: p.score, forYou: p.why, level: levelOf(g.score) };
  });
  const byTime = (x, y) => String(x.f.kickoffIso).localeCompare(String(y.f.kickoffIso));
  const top = [...rows].sort((x, y) => y.general - x.general || byTime(x, y)).slice(0, topN);
  const mine = rows.filter((r) => r.personal >= MIN_PERSONAL && r.forYou.length)
    .sort((x, y) => (y.personal + y.general / 4) - (x.personal + x.general / 4) || byTime(x, y)).slice(0, mineN);
  const used = new Set([...top, ...mine]);
  return { top, mine, others: rows.filter((r) => !used.has(r)).sort(byTime), rows };
}

// ── נתונים ───────────────────────────────────────────────────────
const ymdOf = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(d));
const partsOf = (iso) => Object.fromEntries(new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
const whenOf = (iso) => { const p = partsOf(iso); return `${p.weekday} ${p.day}.${p.month} ${p.hour}:${p.minute}`; };

const WEEKS_BACK = 20;
async function loadPrefs({ leagueId, userId }) {
  const User = require('../models/User');
  const Week = require('../models/Week');
  const Match = require('../models/Match');
  const League = require('../models/League');
  const [user, weeks, leagues] = await Promise.all([
    User.findById(userId, 'theme linkedAccounts matchPrefs').lean(),
    Week.find({ privateLeagueId: leagueId }, '_id').sort({ createdAt: -1 }).limit(WEEKS_BACK).lean(),
    League.find({}, 'name scores365CompetitionId').lean()
  ]);
  // חשבון מקושר = אותו אדם (מנהל + שחקן): הקבוצה שלו מופיעה אולי רק שם
  const linked = user?.linkedAccounts?.length ? await User.find({ _id: { $in: user.linkedAccounts } }, 'theme').lean() : [];
  const { themes } = require('./goliCatalog.json');
  const teams = [...new Set([user, ...linked].map((u) => u?.theme).filter((t) => t && t !== 'default')
    .map((t) => themes.find((x) => x.key === t)?.name).filter(Boolean))];
  const matches = weeks.length
    ? await Match.find({ weekId: { $in: weeks.map((w) => w._id) } }, 'weekId leagueId team1 team2 team1ExternalId team2ExternalId externalId').lean()
    : [];
  const compOf = new Map(leagues.map((l) => [String(l._id), l.scores365CompetitionId]));
  return {
    like: user?.matchPrefs?.like || [], dislike: user?.matchPrefs?.dislike || [], teams,
    habits: habitsOf(matches, (m) => compOf.get(String(m.leagueId)))
  };
}

// טבלאות של התחרויות, בזיכרון לשעה. טבלה שלא הגיעה - הדירוג פשוט בלעדיה
const TABLE_TTL = 3600 * 1000;
const tableCache = new Map();
async function loadTables(ids) {
  const { fetchStandings } = require('./scores365Api');
  const out = new Map();
  await Promise.all(ids.map(async (id) => {
    const hit = tableCache.get(id);
    if (hit && Date.now() - hit.at < TABLE_TTL) { out.set(id, hit.table); return; }
    try {
      const table = await fetchStandings(id);
      tableCache.set(id, { at: Date.now(), table });
      out.set(id, table);
    } catch (e) { console.warn(`🤖 [agent] טבלה ${id}: ${e.message}`); }
  }));
  return out;
}

// "מקום 3" של שתי הקבוצות בטבלה של התחרות. עונה שעוד לא התחילה או גביע בלי טבלה - כלום
const placesOf = (table, id1, id2) => [id1, id2].map((id) => { const t = table?.get(Number(id)); return t && t.played > 0 && t.position > 0 ? t.position : null; });

const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

const isYmd = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const MAX_DAYS = 21;
function rangeOf(args = {}, now = Date.now()) {
  const today = ymdOf(now);
  const plus = (s, n) => new Date(Date.parse(`${s}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  let from = isYmd(args.from) && args.from > today ? args.from : today;
  const days = Math.min(MAX_DAYS, Math.max(0, Number.isFinite(Number(args.days)) && args.days != null ? Math.round(Number(args.days)) : 7));
  let to = isYmd(args.to) ? args.to : plus(from, days);
  if (to < from) to = from;
  if (to > plus(today, 60)) to = plus(today, 60);
  if (to > plus(from, MAX_DAYS)) to = plus(from, MAX_DAYS);
  return { from, to };
}

// פרטים מהעמוד של המשחק (ערוץ ויחסים) - רק למי שסביר שיוצג
async function addDetails(rows) {
  const { fetchGameBrief } = require('./scores365Api');
  const queue = [...rows];
  const worker = async () => {
    while (queue.length) {
      const { f } = queue.shift();
      try { Object.assign(f, await fetchGameBrief(f.apiId)); } catch (e) { /* בלי ערוץ ויחסים */ }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

// args: { days, from, to, team, competition } - מה שהמודל ביקש
// refFor: משחק -> כינוי F, כדי שאפשר יהיה לייבא אותו לשבוע באותה תשובה
async function upcomingMatches(args, ctx, find = search) {
  const res = await find(args, ctx);
  // "מתי ריאל מדריד משחקת?" ואין משחק השבוע (פגרה) - ממשיכים לחפש הלאה
  // גם "יש ליגה הולנדית?" בזמן פגרה
  if (res.total || !(args.team || args.competition) || args.to || args.from) return res;
  const wide = await find({ ...args, days: MAX_DAYS }, ctx);
  return { ...wide, searchedFurther: `אין משחק ב-${res.range}, החיפוש הורחב` };
}

// המשחק הראשון ברשימה, לפי זמן
function nextOf(list) {
  const f = list.reduce((a, b) => (!a || Date.parse(b.kickoffIso) < Date.parse(a.kickoffIso) ? b : a), null);
  return f ? `${whenOf(f.kickoffIso)} ${f.home.name} - ${f.away.name} (${f.competition})` : undefined;
}

async function search(args, { leagueId, userId, competitions, refFor = () => undefined, now = Date.now() }) {
  const { fetchSchedule } = require('./scores365Api');
  const Match = require('../models/Match');
  const Week = require('../models/Week');
  const { from, to } = rangeOf(args, now);
  const compById = new Map(competitions.filter((c) => c.scores365CompetitionId).map((c) => [Number(c.scores365CompetitionId), c]));
  const [all, prefs] = await Promise.all([
    fetchSchedule({ competitionIds: [...compById.keys()], fromDate: from, toDate: to }),
    loadPrefs({ leagueId, userId })
  ]);
  const inRange = all.filter((f) => compById.has(f.competitionId) && Date.parse(f.kickoffIso) > now && ymdOf(f.kickoffIso) >= from && ymdOf(f.kickoffIso) <= to)
    .map((f) => ({ ...f, competition: compById.get(f.competitionId).name }));
  let list = inRange;
  if (args.team) list = list.filter((f) => hits(args.team, f));
  if (args.competition) list = list.filter((f) => hitsComp(args.competition, f));

  // טבלאות: התחרויות של המשחקים, וגם ליגת הבית של קבוצות במשחקי גביע
  const tableIds = [...new Set(list.flatMap((f) => [f.competitionId, f.home.mainCompetitionId, f.away.mainCompetitionId]))].filter((id) => compById.has(id)).slice(0, 14);
  const tables = await withTimeout(loadTables(tableIds), 8000, new Map());

  const first = rank(list, { tables, prefs, topN: 12, mineN: 8 });
  await withTimeout(addDetails([...new Set([...first.top, ...first.mine])]), 9000);
  const { top, mine, others } = rank(list, { tables, prefs });

  const ids = [...new Set([...top, ...mine].map((r) => r.f.apiId))];
  const existing = ids.length ? await Match.find({ externalId: { $in: ids } }, 'externalId weekId').lean() : [];
  const weeks = existing.length ? await Week.find({ _id: { $in: existing.map((m) => m.weekId) }, privateLeagueId: leagueId }, 'name').lean() : [];
  const inWeek = (id) => weeks.find((w) => existing.some((m) => m.externalId === id && String(m.weekId) === String(w._id)))?.name;

  const place = (f, t) => {
    const own = tables.get(f.competitionId)?.get(t.id);
    if (own) return `${t.name} מקום ${own.position} (${own.points} נק׳)`;
    const home = tables.get(t.mainCompetitionId)?.get(t.id);
    return home ? `${t.name} מקום ${home.position} ב${compById.get(t.mainCompetitionId)?.name || 'ליגה'}` : null;
  };
  const view = (r) => {
    const { f } = r;
    const o = f.odds;
    const [p1, p2] = placesOf(tables.get(f.competitionId), f.home.id, f.away.id);
    const out = {
      ref: refFor(f), match: `${f.home.name}${p1 ? ` (מקום ${p1})` : ''} - ${f.away.name}${p2 ? ` (מקום ${p2})` : ''}`, when: whenOf(f.kickoffIso), competition: f.competition,
      round: f.round || undefined, interest: r.level, why: r.why,
      table: [place(f, f.home), place(f, f.away)].filter(Boolean).join(', ') || undefined,
      odds: o?.homeWin && o?.draw && o?.awayWin ? `1: ${o.homeWin}, X: ${o.draw}, 2: ${o.awayWin}` : undefined,
      tv: f.channels?.length ? f.channels.join(', ') : undefined,
      alreadyInWeek: inWeek(f.apiId)
    };
    if (r.forYou.length) out.forYou = r.forYou;
    return out;
  };

  const names = (map) => [...map.values()].slice(0, 8).map((x) => `${x.name} (${x.count})`).join(', ');
  const playing = new Set(inRange.map((f) => f.competitionId));
  const idle = [...prefs.habits.comps.keys()].filter((id) => !playing.has(id)).map((id) => compById.get(id)?.name).filter(Boolean);
  return {
    range: `${from} עד ${to}`,
    ...(idle.length && !args.team && !args.competition && Date.parse(to) - Date.parse(from) >= 4 * DAY ? { mustMention: `לא משחקות בתאריכים האלה: ${idle.join(', ')}` } : {}),
    total: list.length,
    nextMatch: nextOf(list),
    preferences: {
      saidLikes: prefs.like, saidDislikes: prefs.dislike,
      themeTeams: prefs.teams,
      oftenPicks: prefs.habits.teams.size ? `מתוך ${prefs.habits.weeks} השבועות האחרונים: ${names(prefs.habits.teams)}` : 'אין עדיין מספיק שבועות'
    },
    topGeneral: top.map(view),
    topForYou: mine.map((r) => (top.includes(r) ? { ...view(r), alsoInGeneral: true } : view(r))),
    others: others.slice(0, 40).map((r) => `${whenOf(r.f.kickoffIso)} ${r.f.home.name} - ${r.f.away.name} (${r.f.competition})`),
  };
}

module.exports = { nextOf, loadTables, withTimeout, placesOf, upcomingMatches, loadPrefs, generalScore, personalScore, habitsOf, rank, rangeOf, levelOf, RIVALRIES };
