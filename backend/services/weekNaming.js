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
//   שני        -> אמצע השבוע הקרוב (שלישי-חמישי)
//   שלישי-חמישי -> אמצע השבוע הזה (היום עד חמישי)
//   שישי-ראשון -> הסופ"ש הזה (היום עד שני)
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
  const midFirst = dow >= 1 && dow <= 4;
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
      return { name: league.name, kind: kindOf(league), order: Number(league.order) || 0, count: fixtures.length, rounds };
    })
    .sort((a, b) => a.order - b.order || b.count - a.count);

  // אילו ימים יש בהם משחקים בפועל (ולא רק הטווח שנבחר)
  const days = [...new Set(fixturesByLeague.flatMap((x) => (x.fixtures || []).map((f) =>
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

const trailingNumber = (name) => {
  const m = String(name || '').trim().match(/^(.*?)[\s#-]*(\d{1,3})$/);
  return m ? { base: m[1].trim(), n: Number(m[2]) } : null;
};
const norm = (s) => String(s || '').replace(/["״׳']/g, '').replace(/\s+/g, ' ').trim();

// המספר הבא לבסיס הזה בעונה (1 אם עוד לא היה)
const nextNumber = (history, base, season) => {
  const want = norm(base);
  let max = 0;
  for (const w of history) {
    if (season && w.season && w.season !== season) continue;
    const t = trailingNumber(w.name);
    if (t && norm(t.base) === want) max = Math.max(max, t.n);
  }
  return max + 1;
};

// הסגנון האחרון שהמנהל השתמש בו: "סופ"ש 2" -> בסיס 'סופ"ש'
const recentBases = (history) => {
  const out = [];
  for (const w of [...history].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))) {
    const t = trailingNumber(w.name);
    if (t && t.base && !out.includes(t.base)) out.push(t.base);
    if (out.length >= 3) break;
  }
  return out;
};

// ---------- הצעות לפי כללים ----------

const WEEKEND_BASE = 'סופ"ש';
const MIDWEEK_BASE = 'אמצע שבוע';

const ruleSuggestions = (facts, history = []) => {
  const out = [];
  const add = (name, why) => {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (clean && !out.some((s) => norm(s.name) === norm(clean))) out.push({ name: clean, why, source: 'rules' });
  };
  const season = facts.season;
  const has = (kind) => facts.competitions.filter((c) => c.kind === kind);
  const europe = has('europe');
  const leagues = has('league');
  const cups = has('cup');
  const nations = has('national');

  // 1. מועד מיוחד
  if (facts.holiday) {
    const base = facts.dayKind === 'midweek' ? MIDWEEK_BASE : WEEKEND_BASE;
    add(`${base} ${facts.holiday}`, `השבוע נופל על ${facts.holiday}`);
  }

  // 2. מה שמגדיר את השבוע
  if (nations.length && !leagues.length) {
    add(`חלון נבחרות ${nextNumber(history, 'חלון נבחרות', season)}`, `משוחקים רק משחקי נבחרות (${nations.map((c) => c.name).join(', ')})`);
  }
  if (europe.length && facts.dayKind !== 'weekend') {
    const main = europe[0];
    const round = main.rounds.length === 1 ? ` - ${main.rounds[0]}` : '';
    add(`${main.name}${round}`, `אמצע שבוע עם ${europe.map((c) => c.name).join(', ')}`);
    add(`ערב אירופי ${nextNumber(history, 'ערב אירופי', season)}`, 'משחקים אירופאיים באמצע השבוע');
  }
  if (cups.length && !europe.length && cups.reduce((n, c) => n + c.count, 0) >= leagues.reduce((n, c) => n + c.count, 0)) {
    add(`שבוע גביע ${nextNumber(history, 'שבוע גביע', season)}`, `רוב המשחקים בגביע (${cups.map((c) => c.name).join(', ')})`);
  }

  // 3. המשך המספור של המנהל
  const kindBase = facts.dayKind === 'weekend' ? WEEKEND_BASE : facts.dayKind === 'midweek' ? MIDWEEK_BASE : null;
  // בסיס שמתאר ימים ("סופ"ש", "אמצע שבוע") ממשיך רק בשבוע מאותו סוג
  const baseKind = (base) => (/סופ/.test(base) ? 'weekend' : /אמצע/.test(base) ? 'midweek' : null);
  for (const base of recentBases(history)) {
    const bk = baseKind(base);
    if (bk && facts.dayKind !== 'mixed' && bk !== facts.dayKind) continue;
    add(`${base} ${nextNumber(history, base, season)}`, 'המשך המספור של השבועות הקודמים');
  }
  if (kindBase) add(`${kindBase} ${nextNumber(history, kindBase, season)}`, facts.dayKind === 'weekend' ? 'משחקים בסוף השבוע' : 'משחקים באמצע השבוע');

  // 4. מחזור ליגה, כשכל הליגה הראשית באותו מחזור
  const top = leagues[0];
  if (top && top.rounds.length === 1 && /\d/.test(top.rounds[0])) add(top.rounds[0], `${top.name}: ${top.rounds[0]}`);

  return out;
};

module.exports = { windows, israelToday, weekFacts, ruleSuggestions, nextNumber, seasonOf, kindOf, holidayIn, trailingNumber };
