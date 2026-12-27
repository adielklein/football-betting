// רובוגול רואה את המסכים (כלי app_screen, למנהל הראשי): כל מסך באפליקציה
// נקרא מאותו נתיב GET שהמסך עצמו קורא, עם ההרשאות של מי ששואל. לכן התשובה
// זהה למה שמוצג, ואין צורך שהמודל ישחזר את החישוב משאילתות.
//
// הרשימה סגורה: רק קריאות, ורק נתיבים שלא משנים דבר ולא מחזירים סיסמאות.
const { clean } = require('./agentData');
const { findUser } = require('./playerCompare');
const { resolveMonth } = require('./monthStatus');
const { seasonOf } = require('./weekNaming');

// needs: מה חייב כדי לבנות את הכתובת. user / week / match / month
const SCREENS = {
  today: { path: () => '/admin/today', about: 'מסך "היום" של המנהל: מה פתוח, מי חסר, מה דורש טיפול' },
  league_status: { path: (p) => `/private-leagues/${p.league}/status`, about: 'לשונית "מצב" בניהול: מי הימר ומי חסר, תשלומים, מי לא נכנס, תוצאות חסרות' },
  league_settings: { path: (p) => `/private-leagues/${p.league}`, about: 'הגדרות וכללי הליגה' },
  league_members: { path: (p) => `/private-leagues/${p.league}/members`, about: 'חברי הליגה והתפקידים' },
  all_leagues: { path: () => '/private-leagues', about: 'כל הליגות: כמה חברים, מנהלים, שבוע אחרון' },
  leagues_creation_settings: { path: () => '/private-leagues/settings/creation', about: 'מי רשאי לפתוח ליגות והמגבלות' },
  leagues_deletion_settings: { path: () => '/private-leagues/settings/deletion', about: 'הגדרות מחיקת ליגה ושחזור' },
  leaderboard: { path: () => '/scores/leaderboard', about: 'הטבלה הכללית (כל הזמנים)' },
  standing: { needs: ['user'], path: (p) => `/scores/standing/${p.user}`, about: 'המקום והנקודות של שחקן החודש, כמו בכותרת שלו' },
  live_table: { needs: ['week'], path: (p) => `/external/live-table/${p.week}`, about: '"הטבלה עכשיו": הדירוג אם המשחקים החיים ייגמרו כרגע' },
  live_scores: { needs: ['week'], path: (p) => `/external/live/${p.week}`, about: 'תוצאות ודקות חיות של משחקי השבוע' },
  week_bets: { needs: ['week'], path: (p) => `/bets/week/${p.week}`, about: 'כל ההימורים של השבוע' },
  missing_bets: { needs: ['week'], path: (p) => `/notifications/pending-bettors/${p.week}`, about: 'מי עוד לא השלים הימורים לשבוע' },
  match_insights: { needs: ['match'], path: (p) => `/external/insights/${p.match}`, about: 'חלון "נתונים" של משחק: תחזית, כושר, ראש בראש' },
  match_insights_extended: { needs: ['match'], path: (p) => `/external/insights/${p.match}/extended`, about: 'נתונים מורחבים: פצועים, הרכבים, שופט, אצטדיון' },
  player_stats: { needs: ['user'], path: (p) => `/stats/user/${p.user}`, about: 'מסך הסטטיסטיקה של שחקן' },
  wrapped: { needs: ['user', 'month'], path: (p) => `/stats/wrapped/${p.user}?season=${p.season}&month=${p.month}`, about: 'הסיכום החודשי של שחקן' },
  hall_of_fame: { path: () => '/stats/hall-of-fame', about: 'היכל התהילה: אלופים, תארים ושיאים' },
  luck_table: { path: () => '/stats/luck-table', about: 'טבלת המזל' },
  courage_table: { path: () => '/stats/courage-table', about: 'טבלת האומץ' },
  admin_stats: { path: () => '/stats/admin', about: 'מסך הסטטיסטיקה של המנהל' },
  score_audit: { needs: ['month'], path: (p) => `/scores/audit?month=${p.month}&season=${p.season}`, about: 'בדיקת תקינות הניקוד לחודש' },
  payment_reminder: { path: (p) => `/payments/league/${p.league}/reminder`, about: 'הגדרות תזכורת התשלום ומתי הבאה' },
  push_overview: { path: () => '/notifications/admin/overview', about: 'לכל שחקן: התראות פעילות או לא, כמה מכשירים, ואילו התראות בחר' },
  sent_pushes: { path: () => '/notifications/sent', about: 'הודעות שנשלחו: לכמה הגיעו, מי לחץ ומי לא' },
  last_seen: { path: () => '/activity/last-seen', about: 'מתי כל שחקן היה פעיל לאחרונה' },
  user_activity: { needs: ['user'], path: (p) => `/activity?limit=100&userId=${p.user}`, about: 'יומן הפעילות של שחקן' },
  story_views: { needs: ['week'], path: (p) => `/activity/story-views?kind=story&ref=${p.week}`, about: 'מי ראה את סיפור השבוע' },
  wrapped_views: { needs: ['month'], path: (p) => `/activity/story-views?kind=wrapped&ref=${encodeURIComponent(`${p.season}:${p.month}`)}`, about: 'מי ראה את הסיכום החודשי' },
  admin_log: { path: () => '/audit?limit=150', about: 'יומן פעולות המנהלים (150 האחרונות)' },
  client_errors: { path: () => '/logs/client-errors', about: 'תקלות פתוחות אצל משתמשים' },
  usage: { path: () => '/admin/usage', about: 'נפח המסד והשרת מול המכסה החינמית' },
  provider_health: { path: () => '/external/365-health', about: 'האם 365scores עונה' },
  version: { path: () => '/version', about: 'איזו גרסה רצה ומתי השרת עלה' }
};
const screensText = () => Object.entries(SCREENS).map(([k, s]) => `- ${k}${s.needs ? ` (צריך ${s.needs.join(', ')})` : ''}: ${s.about}`).join('\n');

const norm = (s) => String(s || '').replace(/["'׳״`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));
const pick = (list, value, nameOf, what) => {
  const v = norm(value);
  const same = list.filter((x) => norm(nameOf(x)) === v);
  const hits = same.length ? same : list.filter((x) => v.length > 1 && norm(nameOf(x)).includes(v));
  if (hits.length === 1) return { hit: hits[0] };
  return { error: `${hits.length ? `יש כמה ${what} מתאימים` : `לא נמצא ${what} "${value}"`}: ${(hits.length ? hits : list).slice(0, 12).map(nameOf).join(' | ')}` };
};

// כינוי (U3 / W1 / M2), שם או מזהה -> מה שהכתובת צריכה
async function resolveParams(args, snap, needs = []) {
  const p = { league: snap.leagueId };
  if (args.league) {
    const all = await require('../models/PrivateLeague').find({ deletedAt: null }, 'name').lean();
    const r = pick(all, args.league, (l) => l.name, 'ליגות');
    if (r.error) return r;
    p.league = String(r.hit._id);
  }
  if (needs.includes('user')) {
    if (!args.user) return { error: 'חסר user' };
    const users = Object.values(snap.refs.U || {});
    const members = new Set(snap.memberIds || []);
    const mine = users.filter((u) => members.has(String(u._id)));
    let r = findUser(args.user, snap.refs.U, args.league ? users : mine);
    if (r.error && !args.league) r = findUser(args.user, snap.refs.U, users);
    if (r.error) return r;
    p.user = String(r.user._id);
  }
  if (needs.includes('week')) {
    const Week = require('../models/Week');
    const known = snap.refs.W?.[args.week];
    if (known && !args.league) p.week = String(known._id);
    else {
      const weeks = await Week.find({ privateLeagueId: p.league }, 'name month season createdAt active').sort({ createdAt: -1 }).lean();
      if (!weeks.length) return { error: 'אין שבועות בליגה הזו' };
      if (!args.week || known) p.week = String((weeks.find((w) => w.active) || weeks[0])._id);
      else if (isId(args.week)) p.week = String(args.week);
      else {
        // שם שחוזר (סופ"ש 3 בכל חודש): האחרון, אלא אם צוין חודש
        const inMonth = args.month ? weeks.filter((w) => w.month === Number((resolveMonth(args.month) || '').slice(5))) : weeks;
        const same = inMonth.filter((w) => norm(w.name) === norm(args.week));
        if (same.length) p.week = String(same[0]._id);
        else { const r = pick(inMonth, args.week, (w) => w.name, 'שבועות'); if (r.error) return r; p.week = String(r.hit._id); }
      }
    }
  }
  if (needs.includes('match')) {
    const known = snap.refs.M?.[args.match];
    if (known) p.match = String(known._id);
    else if (isId(args.match)) p.match = String(args.match);
    else return { error: 'חסר match: כינוי M... מתמונת המצב, או המזהה של המשחק (query_data על matches)' };
  }
  if (needs.includes('month')) {
    const m = resolveMonth(args.month);
    if (!m) return { error: `חודש לא ברור: "${args.month}"` };
    p.month = Number(m.slice(5)); p.season = seasonOf(`${m}-15`);
  }
  return { params: p };
}

// תשובה גדולה: מקצרים רשימות ארוכות, ואומרים בדיוק מה קוצר
const MAX_CHARS = 45000;
function fit(value, max = MAX_CHARS) {
  let out = value;
  for (const n of [Infinity, 300, 150, 80, 40, 20, 8]) {
    const cut = [];
    const walk = (v, path) => {
      if (Array.isArray(v)) {
        if (v.length > n) cut.push(`${path || 'הרשימה'}: ${n} מתוך ${v.length}`);
        return v.slice(0, n).map((x) => walk(x, path));
      }
      if (typeof v === 'string' && v.length > 1500) return `${v.slice(0, 1500)}…`;
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, path ? `${path}.${k}` : k)]));
      return v;
    };
    out = walk(value, '');
    if (JSON.stringify(out).length <= max || n === 8) {
      return cut.length ? { data: out, truncated: true, warning: `חלקי (${[...new Set(cut)].slice(0, 6).join('; ')}). אסור לספור או לסכם מהרשימות האלה - לזה stats או query_data עם count` } : { data: out };
    }
  }
  return { data: out };
}

// מזהים בתוצאה -> שמות, שהמודל לא יצטרך לנחש מי זה או לשאול שוב
function namesFor(data, snap) {
  const ids = new Set(JSON.stringify(data || null).match(/\b[a-f0-9]{24}\b/g) || []);
  if (!ids.size) return null;
  const out = {};
  const add = (list, nameOf) => { for (const x of Object.values(list || {})) if (ids.has(String(x._id))) out[String(x._id)] = nameOf(x); };
  add(snap.refs?.U, (u) => u.name);
  add(snap.refs?.W, (w) => w.name);
  add(snap.refs?.C, (c) => c.name);
  add(snap.refs?.M, (m) => `${m.team1} - ${m.team2}`);
  return Object.keys(out).length ? out : null;
}

/** auth - כותרת ההזדהות של המנהל ששאל; fetchImpl - לבדיקות */
async function readScreen(args = {}, snap, { auth, fetchImpl = fetch } = {}) {
  const s = Object.prototype.hasOwnProperty.call(SCREENS, args.screen) ? SCREENS[args.screen] : null;
  if (!s) return { error: `אין מסך "${args.screen}". המסכים: ${Object.keys(SCREENS).join(', ')}` };
  const r = await resolveParams(args, snap, s.needs);
  if (r.error) return { error: r.error };
  const url = `http://127.0.0.1:${process.env.PORT || 5000}/api${s.path(r.params)}`;
  const res = await fetchImpl(url, { headers: { Authorization: auth || '', 'X-League': String(r.params.league || '') }, signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => null);
  if (!res.ok) return { error: `המסך לא נטען (${res.status}): ${body?.message || ''}`.trim() };
  return { screen: args.screen, ...fit(clean(body)) };
}

module.exports = { SCREENS, screensText, readScreen, resolveParams, fit, namesFor };
