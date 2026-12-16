// הצעות לשם שבוע חדש.
//
// השם נגזר ממה שבאמת משוחק בימים האלה (לוח המשחקים של 365, בכל התחרויות
// הפעילות), ומהשמות שכבר ניתנו בעבר - כדי להמשיך את הסגנון והמספור של
// המנהל ולא לכפות סגנון חדש. כאן רק החלק הדטרמיניסטי: עובדות על השבוע
// והצעות לפי כללים. ניסוח חופשי (AI) נשען על אותן עובדות, ואם הוא לא זמין
// ההצעות האלה עומדות בפני עצמן.

const DAY = 24 * 60 * 60 * 1000;

// ---------- תאריכים ----------

const ymd = (d) => d.toISOString().slice(0, 10);
const parseYmd = (s) => new Date(`${s}T12:00:00Z`);
const dayOfWeek = (s) => parseYmd(s).getUTCDay(); // 0 = ראשון

// עונה כדורגל: אוגוסט עד יולי. "2026-27"
const seasonOf = (s) => {
  const d = parseYmd(s);
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() + 1 >= 8 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};

// החלון הבא לפתיחה, לפי היום שבו יוצרים את השבוע (שעון ישראל):
//   ראשון-שני   -> אמצע השבוע הקרוב (שלישי-חמישי)
//   שלישי       -> אמצע השבוע הזה (היום עד חמישי)
//   רביעי-חמישי -> הסופ"ש הקרוב (שישי-שני)
//   שישי-שבת    -> הסופ"ש הזה (היום עד שני)
// alt: החלון השני, להחלפה בלחיצה
const israelToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now);

const addDays = (s, n) => ymd(new Date(parseYmd(s).getTime() + n * DAY));

const windows = (today) => {
  const dow = dayOfWeek(today);
  const toWeekday = (target) => addDays(today, (target - dow + 7) % 7);
  const midweek = (dow >= 2 && dow <= 4)
    ? { kind: 'midweek', from: today, to: toWeekday(4) }
    : { kind: 'midweek', from: toWeekday(2), to: addDays(toWeekday(2), 2) };
  const weekend = (dow === 5 || dow === 6 || dow === 0)
    ? { kind: 'weekend', from: today, to: toWeekday(1) }
    : { kind: 'weekend', from: toWeekday(5), to: addDays(toWeekday(5), 3) };
  // המנהל פותח אמצע שבוע בראשון-שלישי, ומרביעי והלאה כבר את הסופ"ש
  const midFirst = dow >= 0 && dow <= 2;
  return midFirst ? [midweek, weekend] : [weekend, midweek];
};

// ---------- סוג התחרות ----------

const CUP = /גביע|קופה|קאפ|cup|pokal|coupe|copa/i;
const EUROPE = /אלופות|אירופה|קונפרנס|champions|europa|conference/i;
const NATIONS = /נבחר|מונדיאל|יורו|מוקדמות|world cup|nations|euro\b/i;

const kindOf = (league) => {
  const name = `${league?.name || ''} ${league?.scores365Name || ''}`;
  if (league?.type === 'national' || NATIONS.test(name)) return 'national';
  if (league?.region === 'אירופה' || EUROPE.test(name)) return 'europe';
  if (CUP.test(name)) return 'cup';
  return 'league';
};

// ---------- חגים (מראה של frontend/src/services/holidays.js) ----------

const HOLIDAY_RANGES = {
  'חנוכה': [['2026-12-04', '2026-12-12'], ['2027-12-24', '2028-01-01'], ['2028-12-12', '2028-12-20'], ['2029-12-01', '2029-12-09'], ['2030-12-20', '2030-12-28']],
  'פורים': [['2027-03-22', '2027-03-24'], ['2028-03-11', '2028-03-13'], ['2029-02-28', '2029-03-02'], ['2030-03-18', '2030-03-20']],
  'פסח': [['2027-04-21', '2027-04-28'], ['2028-04-10', '2028-04-17'], ['2029-03-30', '2029-04-06'], ['2030-04-17', '2030-04-24']],
  'יום העצמאות': [['2027-05-11', '2027-05-12'], ['2028-05-01', '2028-05-02'], ['2029-04-18', '2029-04-19'], ['2030-05-07', '2030-05-08']],
  'שבועות': [['2027-06-10', '2027-06-11'], ['2028-05-30', '2028-05-31'], ['2029-05-19', '2029-05-20'], ['2030-06-06', '2030-06-07']],
  'ראש השנה': [['2027-10-01', '2027-10-03'], ['2028-09-20', '2028-09-22'], ['2029-09-09', '2029-09-11'], ['2030-09-27', '2030-09-29']]
};

const holidayIn = (from, to) => {
  for (const [name, list] of Object.entries(HOLIDAY_RANGES)) {
    if (list.some(([a, b]) => a <= to && b >= from)) return name;
  }
  // בוקסינג דיי ושנה אזרחית - מועדים קבועים שחשובים בכדורגל האנגלי
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const md = d.slice(5);
    if (md === '12-26') return 'בוקסינג דיי';
    if (md === '12-31' || md === '01-01') return 'השנה החדשה';
  }
  return null;
};

// ---------- עובדות על השבוע ----------

// fixturesByLeague: [{ league, fixtures: [{ kickoffIso, round }] }]
const weekFacts = ({ from, to, fixturesByLeague = [] }) => {
  const competitions = fixturesByLeague
    .filter((x) => x.fixtures && x.fixtures.length)
    .map(({ league, fixtures }) => {
      const rounds = [...new Set(fixtures.map((f) => f.round).filter(Boolean))];
      const stages = [...new Set(fixtures.map((f) => f.stage).filter(Boolean))];
      const legs = [...new Set(fixtures.map((f) => f.leg).filter((x) => x != null))];
      return { name: league.name, kind: kindOf(league), order: Number(league.order) || 0, count: fixtures.length, rounds, stages, legs };
    })
    .sort((a, b) => a.order - b.order || b.count - a.count);

  // אילו ימים יש בהם משחקים בפועל (ולא רק הטווח שנבחר)
  // סוג הימים לפי הליגות והמפעלים האירופיים בלבד: משחקי גביע ונבחרות
  // מפוזרים על כל ימי השבוע, ובגללם כמעט כל שבוע נראה "מעורב"
  const core = fixturesByLeague.filter((x) => ['league', 'europe'].includes(kindOf(x.league)));
  const days = [...new Set((core.length && core.some((x) => x.fixtures && x.fixtures.length) ? core : fixturesByLeague).flatMap((x) => (x.fixtures || []).map((f) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(f.kickoffIso))
  )))].sort();
  const dows = days.map(dayOfWeek);
  const range = days.length ? days : [from, to].filter(Boolean);
  const isWeekendDay = (d) => d === 5 || d === 6 || d === 0 || d === 1;
  const dayKind = !dows.length
    ? (from && isWeekendDay(dayOfWeek(from)) ? 'weekend' : 'midweek')
    : dows.every(isWeekendDay) ? 'weekend'
      : dows.every((d) => d >= 2 && d <= 4) ? 'midweek' : 'mixed';

  const first = range[0] || from;
  const last = range[range.length - 1] || to;
  return {
    from: first,
    to: last,
    dayKind,
    competitions,
    holiday: first && last ? holidayIn(first, last) : null,
    month: first ? parseYmd(first).getUTCMonth() + 1 : null,
    season: first ? seasonOf(first) : null
  };
};

// ---------- מספור מההיסטוריה ----------
//
// מההיסטוריה של הליגה הראשית: המספור מתחיל מחדש בכל חודש ("סופ"ש 1" עד
// "סופ"ש 4", ובחודש הבא שוב 1), ולכל סוג מספור משלו ("אמצע שבוע 1",
// "פגרת נבחרות 2"). כתיב שונה של אותו בסיס (סופ"ש / סופ״ש / סופש) נחשב אחד.

const trailingNumber = (name) => {
  const m = String(name || '').trim().match(/^(.*?)[\s#-]*(\d{1,3})$/);
  return m ? { base: m[1].trim(), n: Number(m[2]) } : null;
};
const norm = (s) => String(s || '').replace(/["״׳']/g, '').replace(/\s+/g, ' ').trim();

// המספר הבא לבסיס הזה באותו חודש ועונה (1 אם עוד לא היה)
const nextNumber = (history, base, season, month) => {
  const want = norm(base);
  let max = 0;
  for (const w of history) {
    if (season && w.season && w.season !== season) continue;
    if (month && w.month && Number(w.month) !== Number(month)) continue;
    const t = trailingNumber(w.name);
    if (t && norm(t.base) === want) max = Math.max(max, t.n);
  }
  return max + 1;
};

// בסיסים ממוספרים שהמנהל השתמש בהם לאחרונה, בלי שמות של תחרות מסוימת
// (את אלה בונים מהעובדות, לא מהמספור)
const SPECIFIC = /אלופות|אירופה|קונפרנס|נבחר|מונדיאל|אומות|גביע|גמר|מחזור|עונ|\/|ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר/;
const recentBases = (history) => {
  const out = [];
  // רק השבועות האחרונים: סגנון שהמנהל זנח לא חוזר בהצעות
  for (const w of [...history].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 8)) {
    const t = trailingNumber(w.name);
    if (t && t.base && !SPECIFIC.test(t.base) && !out.some((b) => norm(b) === norm(t.base))) out.push(t.base);
    if (out.length >= 3) break;
  }
  return out;
};

// ---------- הצעות לפי כללים ----------

const WEEKEND_BASE = 'סופ"ש';
const MIDWEEK_BASE = 'אמצע שבוע';
const BREAK_BASE = 'פגרת נבחרות';

// שם לשבוע אירופי, בסגנון ההיסטוריה:
//   שלב הליגה:  "ליגת האלופות מחזור 5"
//   נוקאאוט:     "רבע גמר ליגת האלופות", ובגומלין "גומלין רבע גמר ליגת האלופות"
//   גמר:         "גמר ליגת אירופה"
const europeName = (comp) => {
  const numbered = comp.rounds.find((r) => /\d/.test(r));
  if (numbered && !comp.stages.some((st) => /גמר/.test(st))) return `${comp.name} ${numbered}`;
  const stage = comp.stages.find((st) => /גמר|פלייאוף|נוקאאוט/.test(st)) || comp.rounds.find((r) => /גמר|פלייאוף/.test(r));
  if (stage) return `${comp.legs.includes(2) && !comp.legs.includes(1) ? 'גומלין ' : ''}${stage} ${comp.name}`;
  return comp.name;
};

const shortSeason = (season) => {
  const m = String(season || '').match(/^(\d{4})-(\d{2})$/);
  return m ? `${m[1].slice(2)}/${m[2]}` : season;
};

const ruleSuggestions = (facts, history = []) => {
  const out = [];
  const add = (name, why) => {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (clean && !out.some((s) => norm(s.name) === norm(clean))) out.push({ name: clean, why, source: 'rules' });
  };
  const { season, month } = facts;
  const has = (kind) => facts.competitions.filter((c) => c.kind === kind);
  const europe = has('europe');
  const leagues = has('league');
  const nations = has('national');
  const cups = has('cup');
  const num = (base) => `${base} ${nextNumber(history, base, season, month)}`;

  // סוף העונה: השבוע האחרון בסוף מאי
  if (month === 5 && facts.from && Number(facts.from.slice(8, 10)) >= 25) {
    add(`סוף עונת ${shortSeason(season)}`, 'השבוע האחרון של העונה');
  }

  // פגרת נבחרות: משחקי נבחרות בלי ליגות
  const count = (list) => list.reduce((n, c) => n + c.count, 0);
  const isBreak = count(nations) >= 4 && count(nations) > count(leagues) && !europe.length;
  if (isBreak) {
    add(num(BREAK_BASE), `פגרת נבחרות (${nations.map((c) => c.name).join(', ')})`);
    const main = nations[0];
    const stage = main.stages[0] || (main.rounds.length === 1 && !/\d/.test(main.rounds[0]) ? main.rounds[0] : null);
    add(stage ? `${main.name} - ${stage}` : main.name, `${main.name} בשבוע הזה`);
  }

  // אמצע שבוע אירופי: לפי המפעל הבכיר שמשוחק (אלופות לפני אירופה וקונפרנס)
  // בהיסטוריה: אמצע שבוע נקרא על שם ליגת האלופות כשהיא משוחקת. ליגה
  // אירופית וקונפרנס - רק בגמר; אחרת הם הצעה משנית, אחרי "אמצע שבוע N"
  const rank = (c) => (/אלופות|champions/i.test(c.name) ? 0 : /אירופ|europa/i.test(c.name) ? 1 : 2);
  const mainEurope = europe.length && facts.dayKind !== 'weekend' ? [...europe].sort((a, b) => rank(a) - rank(b))[0] : null;
  const europeLeads = mainEurope && (rank(mainEurope) === 0 || mainEurope.stages.includes('גמר') || mainEurope.rounds.includes('גמר'));
  if (europeLeads) add(europeName(mainEurope), `משוחקת ${mainEurope.name}`);

  // הבסיס הרגיל לפי הימים, ממוספר בתוך החודש
  if (facts.dayKind === 'weekend' || facts.dayKind === 'mixed') add(num(WEEKEND_BASE), `המספור של ${WEEKEND_BASE} בחודש הזה`);
  if (facts.dayKind === 'midweek') add(num(MIDWEEK_BASE), 'אמצע שבוע בלי ליגת האלופות');
  if (mainEurope && !europeLeads) add(europeName(mainEurope), `משוחקת ${mainEurope.name}`);
  if (cups.length && !mainEurope && facts.dayKind !== 'weekend') {
    add(`${cups[0].name}${cups[0].stages[0] ? ` - ${cups[0].stages[0]}` : ''}`, `משוחק ${cups[0].name}`);
  }

  // סגנון אחר שהמנהל משתמש בו (בליגות פרטיות עם מסורת משלהן)
  const baseKind = (base) => (/סופ/.test(base) ? 'weekend' : /אמצע/.test(base) ? 'midweek' : /פגרת/.test(base) ? 'break' : null);
  for (const base of recentBases(history)) {
    const bk = baseKind(base);
    if (bk === 'break' && !isBreak) continue;
    if (bk && bk !== 'break' && facts.dayKind !== 'mixed' && bk !== facts.dayKind) continue;
    add(num(base), 'המשך המספור של השבועות הקודמים');
  }

  return out;
};

module.exports = { windows, israelToday, weekFacts, ruleSuggestions, nextNumber, seasonOf, kindOf, holidayIn, trailingNumber };
