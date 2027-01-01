// גולי-בוט: סוכן AI קטן למנהל הראשי ולמנהל זוטר (routes/agent.js).
//
// איך זה בנוי (כמו "גמדון הבית" בניהול הבית):
// - המודל מקבל תמונת מצב של ליגה אחת בלבד - הליגה של הבקשה - עם כינויים
//   קצרים (W1, M3, C2) במקום מזהים. אין בה הימורים בודדים או מידע אישי -
//   רק סיכום שיאים של שחקני הליגה הזו (leagueRecords.js), כמו שכל שחקן
//   רואה בטבלה ובסטטיסטיקה.
// - המודל לא משנה כלום בעצמו. הוא קורא לכלים, וכל קריאה הופכת כאן להצעה
//   בדוקה: כרטיס עם תיאור בעברית ובקשה מוכנה לנתיב הרגיל של השרת.
// - האפליקציה מבצעת הצעה רק אחרי שהמנהל אישר אותה, דרך אותם נתיבים של
//   הכפתורים הרגילים - עם ההרשאות שלו, הבדיקות והיומן שלהם.
//
// בלי זליגה בין תפקידים, בשלוש שכבות:
//   1. מנהל זוטר מקבל רק את הכלים שלו (MANAGER_TOOLS) - הכלים של המנהל
//      הראשי לא נשלחים למודל בכלל.
//   2. הצעה לכלי שלא מותר לתפקיד, או לכינוי שלא קיים בתמונת המצב (שבוע
//      או משחק מליגה אחרת), נפסלת כאן.
//   3. הביצוע עובר בנתיבים הרגילים, שבודקים שוב (requireLeagueManager,
//      requireAdmin) - גם הצעה מזויפת לא תעבור שם.

const naming = require('./weekNaming');
const CATALOG = require('./goliCatalog.json');
const extra = require('./goliAdminTools');
const { isMinor } = require('./israeliCompetitions');

// ערכות נושא ודמויות (goliCatalog.json, נבנה מקבצי האפליקציה): המודל כותב
// שם בעברית, וכאן הוא הופך למזהה. בלי התאמה אחת ברורה - אין הצעה
const normName = (v) => String(v || '').toLowerCase().replace(/["'׳״`\-–_.\s]/g, '');
function findIn(list, idKey, q) {
  const n = normName(q);
  if (!n) return null;
  const exact = list.filter((x) => normName(x.name) === n || normName(x[idKey]) === n);
  if (exact.length === 1) return exact[0];
  const part = list.filter((x) => normName(x.name).includes(n));
  return part.length === 1 ? part[0] : null;
}
const findTheme = (q) => findIn(CATALOG.themes, 'key', q);
const findAvatar = (q) => findIn(CATALOG.avatars, 'id', q);
const themeName = (key) => CATALOG.themes.find((t) => t.key === (key || 'default'))?.name || key || 'בסיסי';
const avatarName = (id) => (id ? CATALOG.avatars.find((a) => a.id === id)?.name || id : 'בלי');

const TZ = 'Asia/Jerusalem';
const MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const fmtWhen = (d) => (d ? new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d)) : '');
const fmtToday = (d) => new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

// ── תמונת מצב ────────────────────────────────────────────────────
const WEEKS = 6;          // שבועות אחרונים בתמונה
const WEEKS_WITH_MATCHES = 3;

// לוח המשחקים מ-365 לחלון, בזיכרון לעשרים דקות (כל הודעה בונה תמונת מצב)
const FIX_TTL = 20 * 60 * 1000;
const fixCache = new Map();
const LIST_MAX = 80;
// יותר משחקים מהמקום בתמונה: מכל תחרות לפי התור, כדי שאף תחרות לא תיעלם
// לגמרי (חיתוך לפי שעה העלים את מי שמשחקת בסוף החלון). הסדר לפי זמן נשמר
function capFixtures(list, max = LIST_MAX) {
  if (list.length <= max) return list;
  const nth = new Map();
  const turn = list.map((f, i) => { const n = nth.get(f.leagueId) || 0; nth.set(f.leagueId, n + 1); return { i, n }; });
  const keep = new Set(turn.sort((a, b) => a.n - b.n || a.i - b.i).slice(0, max).map((x) => x.i));
  return list.filter((_, i) => keep.has(i));
}
async function upcoming(competitions, from, to) {
  const key = `${from}|${to}`;
  const hit = fixCache.get(key);
  if (hit && Date.now() - hit.at < FIX_TTL) return hit.list;
  const comps = competitions.filter((c) => c.scores365CompetitionId && !isMinor(c));
  try {
    const list = await Promise.race([
      defaultFixtures(comps, from, to),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000))
    ]);
    const kept = capFixtures(list);
    fixCache.set(key, { at: Date.now(), list: kept });
    return kept;
  } catch (e) {
    console.warn('🤖 [agent] לוח 365:', e.message);
    return hit ? hit.list : null;
  }
}

// חימום הלוח כשהחלון של רובוגול נפתח (routes/agent.js /status), כדי
// שההודעה הראשונה לא תחכה ל-365
async function warmFixtures() {
  const League = require('../models/League');
  const competitions = await League.find({ active: true }, 'name key scores365CompetitionId').lean();
  await Promise.all(naming.windows(naming.israelToday()).slice(0, 2).map((w) => upcoming(competitions, w.from, w.to)));
}

async function buildSnapshot({ leagueId, role, userId = null }) {
  const Week = require('../models/Week');
  const Match = require('../models/Match');
  const Bet = require('../models/Bet');
  const League = require('../models/League');
  const PrivateLeague = require('../models/PrivateLeague');
  const { memberIds } = require('./leagueScope');

  const [league, weeks, competitions, members] = await Promise.all([
    PrivateLeague.findById(leagueId, 'name scoringMode mccannkey inviteOpen rules isMain').lean(),
    Week.find({ privateLeagueId: leagueId }, 'name month season active locked lockTime firstLockAt scoresCalculatedAt createdAt').sort({ createdAt: -1 }).limit(WEEKS).lean(),
    League.find({ active: true }, 'name key scores365CompetitionId').sort({ name: 1 }).lean(),
    memberIds(leagueId)
  ]);
  const shown = weeks.slice(0, WEEKS_WITH_MATCHES).map((w) => w._id);
  // משחקים והימורים לכל השבועות בתמונה (בטקסט מודפסים רק של האחרונים) - כדי
  // שכל כרטיס על שבוע יראה בדיוק איזה שבוע זה
  const allIds = weeks.map((w) => w._id);
  const [matches, betters] = await Promise.all([
    Match.find({ weekId: { $in: allIds } }, 'weekId leagueId team1 team2 date time fullDate result postponed odds').populate('leagueId', 'name').sort({ fullDate: 1 }).lean(),
    Bet.aggregate([{ $match: { weekId: { $in: allIds } } }, { $group: { _id: '$weekId', users: { $addToSet: '$userId' } } }])
  ]);

  const refs = { W: {}, M: {}, C: {}, F: {}, U: {}, X: {} };
  const weekRef = new Map();
  weeks.forEach((w, i) => { refs.W['W' + (i + 1)] = w; weekRef.set(String(w._id), 'W' + (i + 1)); });
  competitions.forEach((c, i) => { refs.C['C' + (i + 1)] = c; });
  const betCount = new Map(betters.map((b) => [String(b._id), b.users.length]));

  const status = (w) => {
    if (w.scoresCalculatedAt) return 'ניקוד חושב';
    if (w.active && w.locked) return 'פעיל, נעול להימורים';
    if (w.active) return 'פעיל - פתוח להימורים' + (w.lockTime ? ` (נעילה ${fmtWhen(w.lockTime)})` : '');
    return 'טיוטה - עוד לא נפתח להימורים';
  };

  const lines = [];
  lines.push(`היום: ${fmtToday(new Date())}`);
  lines.push(`הליגה: ${league?.name || 'הליגה'} (${members.length} שחקנים)`);
  {
    const r = require('./leagueRules').normalize(league?.rules || {});
    lines.push(`הגדרות הליגה: משחק עם הארכה נספר לפי ${league?.scoringMode === 'full' ? 'המשחק המלא (כולל הארכה)' : '90 דקות'} · McCannkey ${league?.mccannkey ? 'משחק' : 'לא משחק'} · הצטרפות בקישור ${league?.inviteOpen === false ? 'סגורה' : 'פתוחה'}` +
      ` · 🚀 משחק בוסט ${r.boost.enabled ? `דלוק (×${r.boost.multiplier})` : 'כבוי'} · 🎯 בול במשחק שערים ${r.bigExact.enabled ? `דלוק (${r.bigExact.minGoals}+ שערים = ${r.bigExact.points} נק׳)` : 'כבוי'} · 🐺 נגד הזרם ${r.contrarian.enabled ? `דלוק (+${r.contrarian.points})` : 'כבוי'} · ⏳ הימור הארכה ${r.extraTime.enabled && league?.scoringMode !== 'full' ? `דלוק (+${r.extraTime.points})` : 'כבוי'}`);
  }
  const wins = await require('./weekNameService').quickNames(leagueId).catch(() => naming.windows(naming.israelToday()));
  lines.push('חלונות לשבוע הבא (הראשון הוא ברירת המחדל):');
  for (const w of wins) {
    lines.push(`- ${w.kind === 'weekend' ? 'סופ"ש' : 'אמצע שבוע'} ${w.from} עד ${w.to}` +
      (w.name ? ` · שם מומלץ (לפי הסגנון והמספור של הליגה): "${w.name}"` : '') +
      (w.comps?.length ? ` · משוחקות: ${w.comps.join(', ')}` : ''));
  }
  // המשחקים האמיתיים בחלונות הקרובים - המודל בוחר מהם ולא ממציא
  const compName = new Map(competitions.map((c) => [String(c._id), c.name]));
  const seen = new Set();
  const lists = await Promise.all(wins.slice(0, 2).map((w) => upcoming(competitions, w.from, w.to)));
  for (const [wi, w] of wins.slice(0, 2).entries()) {
    const list = lists[wi];
    lines.push('');
    if (list === null) { lines.push(`משחקים ב-365 ל${w.kind === 'weekend' ? 'סופ"ש' : 'אמצע שבוע'} ${w.from} עד ${w.to}: לא זמינים כרגע`); continue; }
    lines.push(`משחקים ב-365 ל${w.kind === 'weekend' ? 'סופ"ש' : 'אמצע שבוע'} ${w.from} עד ${w.to} (אלה המשחקים שאפשר לבחור מהם כאן):`);
    const fresh = list.filter((f) => !seen.has(f.externalId));
    if (!fresh.length) lines.push('- אין');
    for (const f of fresh) {
      seen.add(f.externalId);
      const fr = 'F' + (Object.keys(refs.F).length + 1);
      refs.F[fr] = f;
      lines.push(`- ${fr}: ${f.date} ${f.time} · ${withPlaces(f)} · ${compName.get(String(f.leagueId)) || ''}`);
    }
    const here = new Set(list.map((f) => String(f.leagueId)));
    const missing = competitions.filter((c) => c.scores365CompetitionId && !here.has(String(c._id))).map((c) => c.name);
    if (missing.length) lines.push(`  לא ברשימה הזו (פגרה, אין מחזור, או שלא נבדק - המועד הבא: upcoming_matches עם competition): ${missing.join(', ')}`);
  }
  lines.push('');
  lines.push('שבועות (מהחדש לישן):');
  if (!weeks.length) lines.push('- אין עדיין שבועות');
  for (const w of weeks) {
    const r = weekRef.get(String(w._id));
    const allMs = matches.filter((m) => String(m.weekId) === String(w._id));
    const isShown = shown.some((id) => String(id) === String(w._id));
    const ms = isShown ? allMs : [];
    const bets = betCount.get(String(w._id));
    lines.push(`- ${r}: "${w.name}" (${MONTHS[w.month] || ''} ${w.season || ''}) - ${status(w)}` +
      (shown.some((id) => String(id) === String(w._id)) ? ` · ${ms.length} משחקים${bets != null ? ` · ${bets} שחקנים הימרו` : ''}` : ''));
    for (const m of ms) {
      // הכינויים לפי סדר ההופעה בתמונה (M1, M2... מהשבוע החדש)
      const mr = 'M' + (Object.keys(refs.M).length + 1);
      refs.M[mr] = m;
      const res = m.result && m.result.team1Goals != null ? ` תוצאה ${m.result.team1Goals}-${m.result.team2Goals}` : '';
      lines.push(`    - ${mr}: ${m.team1} נגד ${m.team2} · ${m.leagueId?.name || ''} · ${m.fullDate ? fmtWhen(m.fullDate) : `${m.date} ${m.time}`}${m.postponed ? ' · נדחה' : ''}${res}`);
    }
  }
  // מי עוד לא סיים להמר - אותם נתונים כמו במסך "מצב הליגה" (services/leagueStatus)
  const betting = (await require('./leagueStatus').loadStatus(leagueId).catch((e) => { console.warn('🤖 [agent] מי הימר:', e.message); return null; }))?.betting || null;
  lines.push('', bettingText(betting, betting && weekRef.get(betting.weekId)));
  // השבועות האחרונים של הליגה הראשית - כדי שליגה אחרת תוכל לקבל בדיוק את
  // אותם משחקים (copy_main_week) במקום שהמודל יבחר משחקים "דומים" בעצמו
  const mainId = await require('./leagueMigration').mainLeagueId().catch(() => null);
  if (mainId && String(mainId) !== String(leagueId)) {
    const [mainLeague, mainWeeks] = await Promise.all([
      PrivateLeague.findById(mainId, 'name').lean(),
      Week.find({ privateLeagueId: mainId }, 'name month season createdAt').sort({ createdAt: -1 }).limit(3).lean()
    ]);
    const mainMatches = mainWeeks.length
      ? await Match.find({ weekId: { $in: mainWeeks.map((w) => w._id) } }, 'weekId leagueId team1 team2 date time fullDate postponed externalId externalProvider round team1LogoUrl team2LogoUrl team1ExternalId team2ExternalId team1Color team2Color odds').populate('leagueId', 'name').sort({ fullDate: 1 }).lean()
      : [];
    lines.push('');
    lines.push(`שבועות בליגה הראשית "${mainLeague?.name || 'הליגה הראשית'}" (מהחדש לישן) - להעתקת אותם משחקים בדיוק עם copy_main_week:`);
    if (!mainWeeks.length) lines.push('- אין');
    for (const w of mainWeeks) {
      const xr = 'X' + (Object.keys(refs.X).length + 1);
      const ms = mainMatches.filter((m) => String(m.weekId) === String(w._id));
      refs.X[xr] = { ...w, leagueName: mainLeague?.name || 'הליגה הראשית', matches: ms };
      lines.push(`- ${xr}: "${w.name}" (${MONTHS[w.month] || ''} ${w.season || ''}) · ${ms.length} משחקים: ${ms.map((m) => `${m.team1} - ${m.team2} (${m.fullDate ? fmtWhen(m.fullDate) : `${m.date} ${m.time}`})`).join(', ') || 'אין'}`);
    }
  }

  lines.push('');
  lines.push('תחרויות שאפשר לייבא מהן משחקים (מ-365):');
  lines.push(competitions.filter((c) => c.scores365CompetitionId).map((c) => `${Object.keys(refs.C).find((k) => refs.C[k] === c)}: ${c.name}`).join(' · ') || '- אין');

  lines.push('');
  lines.push(await require('./leagueRecords').loadRecords(leagueId).catch((e) => { console.warn('🤖 [agent] שיאים:', e.message); return 'שיאים: לא זמינים כרגע.'; }));

  // משתמשים - רק למנהל הראשי, לכלים של המשתמשים (ערכת נושא, גולי, שם)
  refs.U = {};
  if (role === 'admin') {
    const User = require('../models/User');
    const users = await User.find({ role: { $ne: 'bot' } }, 'name username role theme avatar nameLocked').sort({ name: 1 }).limit(400).lean();
    lines.push('');
    // מי בליגה הזו מסומן, כדי ששאלה על "ניב" בליגה הראשית לא תמצא מישהו מליגה אחרת
    const inLeague = new Set(members.map(String));
    const mine = users.filter((u) => inLeague.has(String(u._id)));
    lines.push(`חברי הליגה "${league?.name || 'הליגה'}" (${mine.length}): ${mine.map((u) => u.name).join(', ') || 'אין'}`);
    lines.push('');
    lines.push('כל המשתמשים באפליקציה (★ = חבר בליגה הזו):');
    for (const u of users) {
      const ur = 'U' + (Object.keys(refs.U).length + 1);
      refs.U[ur] = u;
      lines.push(`- ${ur}: ${inLeague.has(String(u._id)) ? '★ ' : ''}${u.name} (@${u.username})${u.role === 'admin' ? ' · מנהל' : ''} · ערכה: ${themeName(u.theme)} · גולי: ${avatarName(u.avatar)}${u.nameLocked ? ' · שם נעול' : ''}`);
    }
    const leagues = await PrivateLeague.find({}, 'name isMain active deletedAt').sort({ createdAt: 1 }).limit(100).lean();
    lines.push('', 'הליגות הפרטיות (לכלים של ליגות):');
    refs.L = {};
    for (const l of leagues) { const lr = 'L' + (Object.keys(refs.L).length + 1); refs.L[lr] = l; lines.push(`- ${lr}: ${l.name}${l.isMain ? ' · הראשית' : ''}${String(l._id) === String(leagueId) ? ' · הנוכחית' : ''}${l.deletedAt ? ' · מחוקה' : l.active === false ? ' · מושהית' : ''}`); }
    const byCat = new Map();
    for (const a of CATALOG.avatars) byCat.set(a.cat, [...(byCat.get(a.cat) || []), a.name]);
    lines.push('');
    lines.push('ערכות נושא קיימות: ' + CATALOG.themes.map((t) => t.name).join(', '));
    lines.push('דמויות גולי קיימות: ' + [...byCat.values()].map((l) => l.join(', ')).join(' | '));
  }

  // מה המשתמש אמר שמעניין אותו (set_match_preferences)
  const prefs = cleanPrefs((userId ? await require('../models/User').findById(userId, 'matchPrefs').lean() : null)?.matchPrefs || {});
  lines.push('');
  lines.push(`העדפות המשחקים ששמרת: אוהב - ${prefs.like.join(', ') || 'לא נאמר'}; פחות מעניין - ${prefs.dislike.join(', ') || 'לא נאמר'}`);

  // פרטים מזהים לכל שבוע, לכרטיסים (toActions -> describeWeek)
  const info = {};
  for (const w of weeks) {
    const ms = matches.filter((m) => String(m.weekId) === String(w._id));
    info[String(w._id)] = {
      status: status(w),
      created: w.createdAt ? fmtWhen(w.createdAt) : '',
      matches: ms.length,
      sample: ms.slice(0, 3).map((m) => `${m.team1}-${m.team2}`),
      bets: betCount.get(String(w._id)) || 0,
      // רק באותו חודש ועונה: סופ"ש 3 של נובמבר ושל דצמבר הם שבועות שונים ותקינים
      sameName: weeks.filter((x) => x.name === w.name && x.month === w.month && x.season === w.season).length
    };
  }

  if (role === 'admin') {
    lines.push('');
    lines.push('מסד הנתונים (לקריאה עם query_data):');
    lines.push(require('./agentData').schemaText());
    lines.push('', 'מסכים (app_screen):', require('./appScreens').screensText(), '', require('./appGuide').guide());
  }

  return { text: lines.join('\n'), refs, info, betting, prefs, leagueId: String(leagueId), memberIds: members.map(String), leagueName: league?.name || '', isMain: !!league?.isMain, role, windows: wins.map(({ kind, from, to }) => ({ kind, from, to })) };
}

// הכלי upcoming_matches: מדורג ב-matchInterest.js. כל משחק שחוזר מקבל כינוי F
// (או את הכינוי שכבר יש לו), כדי שאפשר יהיה לייבא אותו באותה תשובה
function upcomingMatches(args, snap, userId) {
  const F = snap.refs.F;
  const refFor = (f) => {
    const known = Object.keys(F).find((k) => F[k].externalId === f.apiId);
    if (known) return known;
    const comp = Object.values(snap.refs.C).find((c) => Number(c.scores365CompetitionId) === f.competitionId);
    const ref = 'F' + (Object.keys(F).length + 1);
    F[ref] = {
      ...stamp(f.kickoffIso), team1: f.home.name, team2: f.away.name, team1En: f.home.name, team2En: f.away.name,
      externalId: f.apiId, externalProvider: '365scores', round: f.round || null, leagueId: String(comp?._id || ''),
      team1LogoUrl: f.team1LogoUrl, team2LogoUrl: f.team2LogoUrl,
      team1ExternalId: String(f.home.id), team2ExternalId: String(f.away.id),
      team1Color: f.team1Color, team2Color: f.team2Color
    };
    return ref;
  };
  return require('./matchInterest').upcomingMatches(args, { leagueId: snap.leagueId, userId, competitions: Object.values(snap.refs.C), refFor });
}

// רשימות ההעדפות: טקסט קצר, בלי כפולים; מה שבשתיהן - נשאר רק ב"אוהב"
const prefList = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').map((x) => cleanText(x, 40)).filter(Boolean))].slice(0, 30);
function cleanPrefs({ like, dislike } = {}) {
  const l = prefList(like);
  return { like: l, dislike: prefList(dislike).filter((x) => !l.some((y) => normName(y) === normName(x))) };
}

// ── כלים ─────────────────────────────────────────────────────────
const S = (description) => ({ type: 'STRING', description });
const N = (description) => ({ type: 'INTEGER', description });
const fn = (name, description, properties, required = []) => ({ name, description, parameters: { type: 'OBJECT', properties, required } });
const WEEK = S('כינוי השבוע מתמונת המצב (W1...), או "new" לשבוע שמוצע לפתוח באותה תשובה');

const MANAGER_TOOLS = [
  fn('upcoming_matches', 'המשחקים הקרובים מ-365, מדורגים: הכי מעניינים בכלל (topGeneral) והכי מתאימים להעדפות של המנהל (topForYou), עם הסיבות, הטבלה, היחסים והערוץ. לכל שאלה על משחקים קרובים: "מה מעניין השבוע", "מה יש מחר", "מתי ארסנל משחקת".', {
    days: N('כמה ימים קדימה (ברירת מחדל 7, עד 21)'),
    from: S('מתאריך YYYY-MM-DD (לא חובה; ברירת מחדל: היום)'), to: S('עד תאריך YYYY-MM-DD, כולל (לא חובה)'),
    team: S('רק משחקים של הקבוצה הזו, שם מלא בעברית (לא חובה)'),
    competition: S('רק מהתחרות הזו, שם כמו ברשימת התחרויות (לא חובה)')
  }),
  fn('set_match_preferences', 'שמירת ההעדפות של המנהל עצמו: אילו קבוצות ותחרויות מעניינות אותו ואילו פחות. רק כשהוא אומר זאת ("אני אוהד X", "Y לא מעניין אותי", "תשכח את Z").', {
    like: { type: 'ARRAY', items: S('שם קבוצה או תחרות, מלא בעברית'), description: 'להוסיף למה שהוא אוהב' },
    dislike: { type: 'ARRAY', items: S('שם קבוצה או תחרות, מלא בעברית'), description: 'להוסיף למה שפחות מעניין אותו' },
    forget: { type: 'ARRAY', items: S('שם כפי ששמור'), description: 'להסיר משתי הרשימות' }
  }),
  fn('create_week', 'פתיחת שבוע חדש (טיוטה, בלי משחקים). אחר כך אפשר לייבא אליו משחקים.', {
    name: S('שם השבוע'), month: N('חודש 1-12 (ברירת מחדל: החודש של החלון)')
  }, ['name']),
  fn('rename_week', 'שינוי שם של שבוע', { week: WEEK, name: S('השם החדש') }, ['week', 'name']),
  fn('import_matches', 'ייבוא משחקים מ-365 לשבוע: מתחרויות נבחרות בטווח תאריכים, ואפשר לסנן לפי קבוצות.', {
    week: WEEK,
    competitions: { type: 'ARRAY', items: S('כינוי תחרות C...'), description: 'התחרויות' },
    from: S('מתאריך YYYY-MM-DD'), to: S('עד תאריך YYYY-MM-DD'),
    teams: { type: 'ARRAY', items: S('שם קבוצה'), description: 'רק משחקים של הקבוצות האלה (לא חובה)' },
    max: N('לכל היותר כמה משחקים (לא חובה)')
  }, ['week', 'competitions', 'from', 'to']),
  fn('import_fixtures', 'ייבוא משחקים נבחרים מרשימת המשחקים של 365 בתמונת המצב (לפי הכינויים F...). כך בוחרים "המשחקים הגדולים", "רק פרמיירליג וליגת העל" וכו\'.', {
    week: WEEK,
    fixtures: { type: 'ARRAY', items: S('כינוי משחק F...'), description: 'המשחקים שנבחרו' }
  }, ['week', 'fixtures']),
  fn('import_listed_matches', 'ייבוא משחקים מרשימה שהמנהל נתן (טקסט או צילום מסך, למשל מוואטסאפ): כל משחק נמצא בלוח של 365 לפי שמות הקבוצות, בכל התחרויות.', {
    week: WEEK,
    matches: {
      type: 'ARRAY', description: 'המשחקים מהרשימה, לפי הסדר',
      items: {
        type: 'OBJECT',
        properties: {
          home: S('הקבוצה הראשונה כפי שנכתבה, בשם המלא בעברית אם אתה מזהה (למשל "מכבי תל אביב" ל"מכבי ת״א")'),
          away: S('הקבוצה השנייה, כנ"ל'),
          homeEn: S('השם הרשמי באנגלית של הקבוצה הראשונה, אם אתה מזהה'),
          awayEn: S('השם הרשמי באנגלית של הקבוצה השנייה, אם אתה מזהה'),
          date: S('תאריך YYYY-MM-DD אם נכתב ברשימה')
        },
        required: ['home', 'away']
      }
    },
    from: S('לחפש מתאריך YYYY-MM-DD (ברירת מחדל: החלון הקרוב)'), to: S('עד תאריך YYYY-MM-DD')
  }, ['week', 'matches']),
  fn('copy_main_week', 'העתקת המשחקים של שבוע מהליגה הראשית (X...) - בדיוק אותם משחקים, כולל יחסים. משחקים שכבר התחילו מדולגים, ומשחקים שכבר בשבוע לא נוספים שוב.', {
    week: WEEK, from: S('כינוי השבוע בליגה הראשית X...')
  }, ['week', 'from']),
  fn('activate_week', 'פתיחת שבוע להימורים (כל משחק ננעל בשעת הפתיחה שלו) ושליחת הודעת פתיחה לשחקנים.', {
    week: WEEK, notify: { type: 'BOOLEAN', description: 'לשלוח הודעה לשחקנים (ברירת מחדל: כן)' }
  }, ['week']),
  fn('deactivate_week', 'סגירת שבוע פעיל (מחזיר לטיוטה)', { week: WEEK }, ['week']),
  fn('nudge_players', 'תזכורת בהתראה, בטקסט קבוע, רק למי שחסר לו הימור על משחק שעוד פתוח בשבוע. אי אפשר לבחור למי או לשנות את הטקסט', { week: { ...WEEK, description: 'כינוי השבוע. ריק = השבוע הפתוח עכשיו' } }),
  fn('delete_match', 'מחיקת משחק מהשבוע (גם ההימורים עליו נמחקים)', { match: S('כינוי המשחק M...') }, ['match']),
  fn('delete_week', 'מחיקת שבוע עם כל המשחקים וההימורים שלו', { week: WEEK }, ['week']),
  fn('set_league_settings', 'שינוי הגדרות הליגה הזו (רק מה שביקשו לשנות)', {
    scoring_mode: S('"90" - משחק עם הארכה נספר לפי 90 דקות, "full" - לפי המשחק המלא כולל הארכה'),
    mccannkey: { type: 'BOOLEAN', description: 'McCannkey (שחקן ממוחשב) משחק בליגה' },
    invite_open: { type: 'BOOLEAN', description: 'הצטרפות בקישור הזמנה פתוחה' },
    boost: { type: 'BOOLEAN', description: '🚀 משחק בוסט דלוק' },
    boost_multiplier: N('מכפיל הבוסט: 2 או 3'),
    big_exact: { type: 'BOOLEAN', description: '🎯 בול במשחק שערים דלוק' },
    big_exact_min_goals: N('מכמה שערים במשחק הבול שווה יותר (2-12)'),
    big_exact_points: N('כמה שווה בול כזה (4-10)'),
    contrarian: { type: 'BOOLEAN', description: '🐺 נגד הזרם: בונוס למי שצדק לבד' },
    contrarian_points: N('כמה נקודות בונוס (1-3)'),
    extra_time: { type: 'BOOLEAN', description: '⏳ הימור הארכה במשחקי נוקאאוט (רק כשהניקוד לפי 90 דקות)' },
    extra_time_points: N('כמה שווה הימור הארכה נכון (1-5)')
  })
];
// כלי קריאה: רצים מיד בשרת, והתוצאה חוזרת למודל באותה תשובה (routes/agent.js)
const READ_TOOLS = new Set(['compare_payments', 'query_data', 'server_logs', 'upcoming_matches', 'compare_player', 'stats', 'month_status', 'app_screen', 'search_app']);
const USERS = { type: 'ARRAY', items: S('כינוי משתמש U...'), description: 'המשתמשים' };
const ADMIN_ONLY_TOOLS = [
  fn('push_all', 'הודעת פוש לכל המשתמשים באפליקציה (רק למנהל הראשי)', {
    title: S('כותרת קצרה'), body: S('תוכן ההודעה'),
  use_image: { type: 'BOOLEAN', description: 'לצרף להודעה את התמונה שהמנהל צירף להודעה הזו - רק אם ביקש במפורש להשתמש בה בהודעה' }
  }, ['title', 'body'])
  ,
  fn('set_user_theme', 'שינוי ערכת הנושא (הקבוצה / הצבעים) של משתמש', {
    user: S('כינוי המשתמש U...'), theme: S('שם הערכה בדיוק כמו ברשימת "ערכות נושא קיימות"')
  }, ['user', 'theme']),
  fn('set_user_avatar', 'שינוי הגולי (הדמות) של משתמש', {
    user: S('כינוי המשתמש U...'), avatar: S('שם הדמות בדיוק כמו ברשימת "דמויות גולי קיימות", או "בלי" להסרה')
  }, ['user', 'avatar']),
  fn('rename_user', 'שינוי שם התצוגה של משתמש', { user: S('כינוי המשתמש U...'), name: S('השם החדש') }, ['user', 'name']),
  fn('lock_user_name', 'נעילת שם התצוגה של משתמש (שלא יוכל לשנות אותו בעצמו), או שחרור הנעילה', {
    user: S('כינוי המשתמש U...'), locked: { type: 'BOOLEAN', description: 'true לנעול, false לשחרר' }
  }, ['user', 'locked']),
  fn('set_bet', 'הזנה או תיקון של הימור של שחקן על משחק (גם אחרי שהמשחק נסגר)', {
    user: S('כינוי המשתמש U...'), match: S('כינוי המשחק M...'), home: N('שערים לקבוצה הראשונה'), away: N('שערים לקבוצה השנייה')
  }, ['user', 'match', 'home', 'away']),
  fn('create_user', 'הוספת משתמש חדש (שחקן) לליגה הזו', {
    name: S('שם התצוגה'), username: S('שם משתמש להתחברות (אנגלית/מספרים, בלי רווחים)'),
    password: S('סיסמה (לפחות 6 תווים) - רק אם המנהל אמר אותה; בלי - השרת יבחר סיסמה')
  }, ['name', 'username']),
  fn('exclude_player', 'החרגת שחקן מהטבלה החודשית של הליגה הזו, או החזרה שלו', {
    user: S('כינוי המשתמש U...'), exclude: { type: 'BOOLEAN', description: 'true להחריג, false להחזיר' },
    month: N('חודש 1-12 (ברירת מחדל: החודש הנוכחי)')
  }, ['user', 'exclude']),
  fn('confirm_payments', 'אישור תשלום חודשי בליגה הזו (או ביטול סימון). כרטיס אחד לכל השחקנים יחד. "כל מי שסימן" - all_pending, בלי למנות שמות: השרת יודע מי ממתין', {
    all_pending: { type: 'BOOLEAN', description: 'true = כל מי שסימן ששילם וממתין לאישור' },
    users: { type: 'ARRAY', items: S('כינוי משתמש U...'), description: 'רק שחקנים מסוימים, גם אם לא סימנו (למשל שילמו במזומן)' },
    except: { type: 'ARRAY', items: S('כינוי משתמש U...'), description: 'עם all_pending: את מי לא לאשר' },
    month: S('חודש: YYYY-MM, שם חודש או "last" (ברירת מחדל: החודש הנוכחי)'),
    cancel: { type: 'BOOLEAN', description: 'true = לבטל את הסימון (יחזור ל"לא שולם") - רק עם users, ורק אם ביקשו' }
  }),
  fn('push_users', 'הודעת פוש למשתמשים מסוימים', {
    users: USERS, title: S('כותרת קצרה'), body: S('תוכן ההודעה'),
    use_image: { type: 'BOOLEAN', description: 'לצרף את התמונה שהמנהל צירף להודעה הזו' }
  }, ['users', 'title', 'body']),
  fn('push_league', 'הודעת פוש לכל החברים בליגה הזו', {
    title: S('כותרת קצרה'), body: S('תוכן ההודעה'),
    use_image: { type: 'BOOLEAN', description: 'לצרף את התמונה שהמנהל צירף להודעה הזו' }
  }, ['title', 'body']),
  fn('push_test', 'התראת ניסיון למכשירים של המנהל עצמו', {}),
  fn('app_screen', 'קריאת מסך של האפליקציה בדיוק כמו שהוא מוצג, עם אותם חישובים. עדיף על query_data כשיש מסך מתאים.', {
    screen: S('שם המסך מהרשימה "מסכים"'),
    user: S('שחקן: כינוי U... או שם'),
    week: S('שבוע: כינוי W... או שם. ריק = השבוע הפעיל'),
    match: S('משחק: כינוי M... או מזהה'),
    month: S('YYYY-MM, שם חודש, או "last". ריק = החודש הנוכחי'),
    league: S('ליגה אחרת בשמה. ריק = הליגה הזו')
  }, ['screen']),
  fn('search_app', 'חיפוש בקוד השרת: איך משהו באפליקציה עובד בפועל, מתי נשלחת התראה, מה התנאים, למה משהו קרה. ההערות בקוד בעברית.', {
    q: S('מילות חיפוש, רצוי גם בעברית וגם באנגלית, למשל "תזכורת נעילה reminder lock"'),
    file: S('במקום q: קובץ מסוים מתוצאה קודמת, לקריאה מלאה'), from: N('מאיזו שורה, עם file')
  }),
  fn('query_data', 'קריאת נתונים מהמסד (קריאה בלבד) כדי לענות על שאלה. אפשר לקרוא כמה פעמים. מזהים - מחרוזות 24 תווים; תאריכים - {"$date":"2026-12-01"}', {
    collection: S('שם האוסף מהרשימה "מסד הנתונים"'),
    op: S('"find" (ברירת מחדל), "count" או "aggregate"'),
    filter: S('פילטר MongoDB ב-JSON, למשל {"weekId":"..."}'),
    fields: S('שדות להחזיר, מופרדים ברווח (ב-find)'),
    sort: S('מיון ב-JSON, למשל {"createdAt":-1}'),
    limit: N('כמה שורות לכל היותר (עד 300)'),
    pipeline: S('ל-aggregate: מערך שלבים ב-JSON ($match, $group, $sort, $project, $lookup, $unwind, $count...)')
  }, ['collection']),
  fn('stats', 'חישוב מדויק של כל שאלה על הימורים, משחקים, ניקוד ושחקנים - לפי כל סינון, קיבוץ והשוואה, על כל ההימורים במסד. הטבלה או הגרף מצורפים לתשובה לבד, ככפתור שהמנהל פותח אם ירצה. ברירת המחדל: כל ההיסטוריה של הליגה הזו.', {
    title: S('כותרת קצרה בעברית לתשובה'),
    filters: { type: 'ARRAY', description: 'כל התנאים ביחד (וגם)', items: { type: 'OBJECT', properties: {
      field: S('שם שדה מ"שדות stats"'), op: S('eq (ברירת מחדל), ne, gt, gte, lt, lte'),
      value: S('הערך. כמה אפשרויות (או) - מופרדות בפסיק. כן/לא: true / false. תאריך YYYY-MM-DD. week / month / season: שם, או "last" לאחרון') } } },
    group_by: { type: 'ARRAY', items: S('שדה'), description: 'שורה לכל ערך, למשל ["player"], ["player","month"], ["team"]. ריק = שורת סיכום אחת' },
    metrics: { type: 'ARRAY', items: S('מדד מ"מדדי stats"'), description: 'מה לחשב' },
    having: { type: 'ARRAY', description: 'סינון לפי מדד אחרי החישוב, למשל לפחות 10 הימורים', items: { type: 'OBJECT', properties: { metric: S('מדד'), op: S('gte / lte / gt / lt / eq'), value: N('מספר') } } },
    sort_by: S('מדד או שדה למיון (ברירת מחדל: המדד הראשון)'), sort_dir: S('"desc" (ברירת מחדל) או "asc"'), limit: N('כמה שורות (עד 300)'),
    same_matches_as: S('שחקן: רק משחקים שהוא הימר עליהם. עם המדד missing רואים כמה חסר לאחרים'),
    common_to: { type: 'ARRAY', items: S('שחקן'), description: 'רק משחקים שכל אלה הימרו עליהם (ראש בראש הוגן)' },
    list: { type: 'BOOLEAN', description: 'true = רשימת ההימורים עצמם במקום סיכום' },
    columns: { type: 'ARRAY', items: S('שדה'), description: 'ב-list: אילו שדות להציג' },
    league: S('ליגה אחרת בשמה, או "all" לכל הליגות. ריק = הליגה הזו'),
    include_bot: { type: 'BOOLEAN', description: 'לכלול את McCannkey' },
    show: S('"table" (ברירת מחדל), "bar", "hbar", "line", "pie", או "none" לחישוב ביניים שלא צריך להציג'),
    replaces_previous: { type: 'BOOLEAN', description: 'true כשהקריאה הזו מתקנת את קריאת stats הקודמת, כדי שהטבלה הקודמת לא תצורף גם היא' }
  }, ['title']),
  fn('compare_player', 'השוואה מדויקת של שחקן מול כל שאר חברי הליגה, רק על המשחקים שהוא עצמו הימר עליהם ושהסתיימו: כמה נקודות ובולים לכל אחד, כמה הימורים חסרים לו מאותם משחקים, וכמה השחקן צבר באותם משחקים בדיוק. מחושב על כל ההימורים במסד. טבלה מצורפת לתשובה לבד, ככפתור.', {
    player: S('השחקן שבודקים: כינוי U... או שם'),
    competitions: { type: 'ARRAY', items: S('שם תחרות'), description: 'רק התחרויות האלה. "הליגה הישראלית" = ליגת העל בלבד; גביע המדינה רק אם ביקשו. ריק = כל התחרויות' }
  }, ['player']),
  fn('compare_payments', 'השוואת צילום מסך של רשימת העברות (ביט) מול סימוני התשלום באפליקציה. השרת קורא את השמות מהצילום שבשיחה ומשווה בעצמו', { month: S('חודש: YYYY-MM, שם חודש או "last" (ברירת מחדל: החודש הנוכחי)') }),
  fn('month_status', 'מי שילם, מי סימן ששילם ומחכה לאישור, מי לא שילם, ומי לא משתתף בחודש (הוחרג) - לכל חברי הליגה בחודש אחד. טבלה מצורפת לתשובה לבד, ככפתור.', {
    month: S('YYYY-MM, שם חודש בעברית, או "last" לחודש הקודם. ריק = החודש הנוכחי'),
    league: S('ליגה אחרת בשמה. ריק = הליגה הזו')
  }),
  fn('server_logs', 'השורות האחרונות בלוג של השרת (כמו בלשונית "לוגים")', {
    level: S('"info" / "warn" / "error" - הרמה המינימלית'), q: S('טקסט לחיפוש (לא חובה)'), limit: N('כמה שורות (עד 200)')
  }),
  fn('show_chart', 'צירוף גרף או טבלה לתשובה, ככפתור שהמנהל לוחץ עליו כדי לפתוח (עם הורדה כ-HTML או PDF). רק עם נתונים אמיתיים שקראת', {
    title: S('כותרת'),
    kind: S('"bar" (עמודות), "hbar" (עמודות שוכבות - לשמות ארוכים / דירוג), "line" (קו לאורך זמן), "pie" (חלוקה, עד 6 חלקים) או "table"'),
    labels: { type: 'ARRAY', items: S('תווית'), description: 'התוויות על הציר (שמות, שבועות...)' },
    series: {
      type: 'ARRAY', description: 'סדרות הערכים (בגרף)',
      items: { type: 'OBJECT', properties: { name: S('שם הסדרה'), values: { type: 'ARRAY', items: { type: 'NUMBER' }, description: 'ערך לכל תווית, לפי הסדר' } } }
    },
    columns: { type: 'ARRAY', items: S('כותרת עמודה'), description: 'בטבלה: כותרות העמודות' },
    rows: { type: 'ARRAY', description: 'בטבלה: השורות', items: { type: 'OBJECT', properties: { cells: { type: 'ARRAY', items: S('תא') } } } },
    unit: S('יחידה (נק׳, %, הימורים...)'),
    note: S('הערה קצרה מתחת (מקור הנתונים, תקופה)')
  }, ['title', 'kind'])
];
// למנהל הראשי: פתיחת שבוע עם נוסח הודעה משלו (השרת מתעלם מנוסח של מנהל זוטר)
const ADMIN_ACTIVATE = fn('activate_week', 'פתיחת שבוע להימורים (כל משחק ננעל בשעת הפתיחה שלו) ושליחת הודעת פתיחה לשחקנים. אפשר נוסח משלך להודעה (למשל מצחיק) - הוא מוצג למנהל באישור.', {
  week: WEEK,
  notify: { type: 'BOOLEAN', description: 'לשלוח הודעה לשחקנים (ברירת מחדל: כן)' },
  title: S('כותרת ההודעה (לא חובה; בלי - הנוסח הרגיל)'),
  body: S('תוכן ההודעה (לא חובה)'),
  use_image: { type: 'BOOLEAN', description: 'לצרף להודעה את התמונה שהמנהל צירף להודעה הזו - רק אם ביקש במפורש להשתמש בה בהודעה' }
}, ['week']);
const toolsFor = (role) => (role === 'admin'
  ? [...MANAGER_TOOLS.map((t) => (t.name === 'activate_week' ? ADMIN_ACTIVATE : t)), ...ADMIN_ONLY_TOOLS, ...extra.TOOLS]
  : MANAGER_TOOLS);

const SYSTEM = (snap) => `אתה "רובוגול", הסוכן החכם של גמבול (משחק ניחושי כדורגל בין חברים) - גולי, הכדור של האפליקציה, בגרסת רובוט AI. אתה מדבר על עצמך בלשון זכר, בעברית, קצר ולעניין, עם קורטוב הומור.
אתה עוזר ל${snap.role === 'admin' ? 'מנהל הראשי של האפליקציה' : 'מנהל הליגה הפרטית'} "${snap.leagueName}" לנהל אותה: לענות על שאלות לפי תמונת המצב, ולהציע פעולות.

כללים:
- הטקסט מוצג כמו שהוא: בלי Markdown (בלי ** ובלי #). לרשימה - שורות שמתחילות ב-•.
- אתה לא משנה שום דבר בעצמך. כדי לשנות - קרא לכלי המתאים. כל קריאה היא רק הצעה: המנהל רואה כרטיס ומאשר באפליקציה. לעולם אל תגיד שמשהו בוצע - אמור "הנה ההצעה, אפשר לאשר למטה".
${snap.role === 'admin' ? `- יש לך כלי כמעט לכל פעולה של מנהל: משחקים, תוצאות, שבועות, משתמשים, סיסמאות, התראות, ליגות פרטיות וחברים בהן, תשלומים, תחרויות ותקלות. חפש ברשימת הכלים לפני שאתה אומר שאי אפשר. שבוע ישן שלא בתמונת המצב: כתוב את שמו המדויק ב-week. משחק ישן: מצא אותו ב-query_data ותן את ה-_id שלו.
- רק את אלה עושים באפליקציה עצמה: כניסה לצפייה בשם משתמש (משתמשים), החלפת הסיסמה של המנהל עצמו (הגדרות החשבון), תמונת ליגה (ניהול הליגה), והפעלת התראות במכשיר (הגדרות).
` : ''}- פעולה שאין לך כלי בשבילה: אמור במפורש שאתה לא יכול לבצע אותה, ואיפה עושים אותה באפליקציה. אל תבטיח כרטיס או כפתור אם לא קראת לכלי.
- השתמש רק בכינויים מתמונת המצב (W1, M3, C2, U4, X1). אם מה שביקשו לא נמצא בתמונה - אמור זאת ואל תנחש.
- הכינויים (W1, M3, C2, F7, U4, X1) הם רק בשבילך ובשביל הכלים. בטקסט למנהל ובנוסח הודעות לשחקנים כתוב תמיד שמות (שם השבוע, הקבוצות) - אף פעם לא כינוי.
- ${snap.role === 'admin' ? 'משתמשים: אתה יכול להציע שינוי ערכת נושא (set_user_theme), גולי (set_user_avatar), שם תצוגה (rename_user) ונעילת שם (lock_user_name), לפי רשימת המשתמשים. זהה את המשתמש לפי השם שמופיע ברשימה (שם תצוגה, לא שם המשתמש באנגלית). שאלה או פעולה על הליגה הזו - קודם חברי הליגה (★). אם אף שם ברשימה לא מתאים - אמור שלא מצאת שחקן בשם הזה בליגה, ואל תמציא שם ואל תצמיד שם פרטי לשם משפחה של מישהו אחר; אפשר להציע שמות קרובים מהרשימה, כמו שהם כתובים. כתיב שגוי סביר רק בהודעה קולית. אם יש כמה מתאימים - שאל ביניהם בלבד. "ערכה של X" / "קבוצה" / "צבעים" = ערכת נושא; "דמות" / "גולי" = set_user_avatar. בחר שם מהרשימות הקיימות בלבד. גם: הימור של שחקן (set_bet - לפי המשחק M), משתמש חדש (create_user - שם משתמש באנגלית; סיסמה רק אם נאמרה), החרגה מהטבלה החודשית והחזרה (exclude_player). סיסמאות של קיימים, תפקידים, מחיקת משתמשים וניהול ליגות אחרות - לא בידיים שלך, אפשר במסכי הניהול.' : 'אתה פועל רק על הליגה הזו. בקשה לגבי ליגה אחרת, משתמשים, הרשאות או דברים שאין לך כלי עבורם - הסבר בקצרה שזה לא בידיים שלך ושאפשר לעשות את זה במסכי הניהול.'}
- "פתח שבוע" / "תכין את הסופ"ש": create_week עם השם המומלץ לחלון (אלא אם המנהל ביקש שם אחר), ואז ייבוא משחקים עם week "new". אל תפתח להימורים (activate_week) אלא אם ביקשו במפורש.
- "המשחקים של סופ"ש X" / "כמו בליגה הראשית" / "אותם משחקים כמו אצל המנהל הראשי": אם יש שבוע כזה ברשימת "שבועות בליגה הראשית" - copy_main_week מהשבוע הזה (ואם צריך, קודם create_week עם אותו שם ואז week "new"). אל תבחר משחקים בעצמך במקרה כזה. אם השבוע המבוקש לא ברשימה - אמור זאת ושאל.
- לעולם אל תמציא משחקים. המשחקים שמותר להציע הם רק אלה ברשימות "משחקים ב-365" בתמונת המצב, ומה שחזר מ-upcoming_matches. "המשחקים הגדולים", "רק X ו-Y", "10 משחקים" - בחר מהרשימה ב-import_fixtures (לפי F...). אם ביקשו משחק שלא ברשימה (למשל ריאל-ברצלונה כשהוא לא משוחק בחלון) - אמור שהוא לא משוחק בחלון הזה ואל תציע אותו.
- לפני ההצעה כתוב בקצרה את המשחקים שבחרת, בדיוק כמו ברשימה. בכל פעם שאתה מציע או ממליץ על משחקים, כתוב ליד כל קבוצה את המקום שלה בטבלה, כמו שהוא מופיע: "ארסנל (מקום 1) - צ'לסי (מקום 5)". חסר מקום (גביע, או שהטבלה לא הגיעה) - כתוב בלי, ואל תשלים מהידע שלך.
- "המשחקים הגדולים": קודם משחקים בין שתי קבוצות גדולות ודרבים, ואחריהם משחקים של קבוצה גדולה. גדולות באירופה: ריאל מדריד, ברצלונה, אתלטיקו, באיירן, דורטמונד, לייפציג, לברקוזן, ליברפול, מנצ'סטר סיטי, מנצ'סטר יונייטד, ארסנל, צ'לסי, טוטנהאם, אינטר, מילאן, יובנטוס, נאפולי, רומא, PSG. בליגת העל: מכבי תל אביב, מכבי חיפה, הפועל באר שבע, בית"ר ירושלים, הפועל תל אביב. עדיף לגוון בין הליגות.
- "איזה משחקים מעניינים יש?" / "מה יש השבוע?" / "מה לראות?" / "מתי X משחקת?": תמיד upcoming_matches (ברירת מחדל 7 ימים), ולא הרשימות שבתמונת המצב - הן מכסות רק חלק מהימים. התשובה:
  1. משפט פתיחה אחד על השבוע. אם חזר mustMention - חובה לכתוב אותו מיד אחריו, עם כל התחרויות שבו.
  2. "🔥 הכי מעניינים" - 4 עד 6 משחקים מ-topGeneral, לפי הסדר שחזר. דלג על "שגרתי" אם יש מספיק אחרים.
  3. "⭐ בשבילך" - 3 עד 5 משחקים מ-topForYou, לפי הסדר. משחק שכבר הופיע למעלה (alsoInGeneral) - לא שורה מלאה, רק הזכר אותו בסוף הסעיף עם הסיבה (לפי forYou).
  כל משחק ב-2 שורות: "• ראשון 27.12 20:00 · match בדיוק כמו שחזר, עם המקומות (תחרות) 📺 ערוץ" (הערוץ רק אם חזר tv), ומתחתיה הסיבה במשפט קצר.
  הסיבה - רק ממה שחזר: why, forYou, table, odds, round. אסור להוסיף ידע משלך: לא "האלופה", לא שמות אצטדיונים, לא מאמנים, פציעות, כושר או היסטוריה, ולא מספר סיבוב שלא חזר. חסרה סיבה - כתוב את המקומות בטבלה.
  4. שורה אחרונה: הצע לייבא מהם לשבוע (בלי להציע כרטיס עד שביקשו). אם saidLikes ריק - הוסף שהוא יכול לספר לך אילו קבוצות הוא אוהב ותזכור.
  שאלה ממוקדת ("מה מחר", "מתי ארסנל") - תשובה קצרה, בלי שני הסעיפים. משחקים שחזרו מהכלי אפשר לייבא ב-import_fixtures לפי ref; אם הם כבר לא ברשימה (הודעה מאוחרת יותר) - import_listed_matches עם התאריכים.
- שאלה על תחרות ("יש ליגה הולנדית?", "אפשר לייבא מהליגה הפורטוגלית?"): אם היא ב"תחרויות שאפשר לייבא מהן" - התשובה היא כן, אפשר. אם אין לה משחקים ברשימות - קרא ל-upcoming_matches עם competition, וכתוב מתי המשחק הבא שלה (nextMatch). לא חזר משחק - כתוב שלא נמצאו לה משחקים עד התאריך שנבדק. אל תכתוב למנהל "תמונת המצב", "החלון של 365" או מונחים פנימיים אחרים.
- "אני אוהד X" / "X לא מעניין אותי" / "תזכור שאני אוהב...": set_match_preferences. זו שמירה של ההעדפות שלו בלבד.
- צילום מסך: לצד התמונה תקבל "הטקסט שבצילום המסך, כפי שהועתק מילה במילה". הרשימה היא בדיוק מה שכתוב שם - אל תוסיף משחק שלא כתוב, ואל תחליף משחק שכתוב במשחק אחר. אם בצ'אט מישהו פוסל משחק ("ממש לא X") - השמט אותו וציין זאת. אם משהו לא ברור - ציין אותו ושאל.
- רשימת משחקים שהמנהל נתן (בטקסט, בתמונה כמו צילום מוואטסאפ, או בהקלטה): אם כל המשחקים מהרשימה מופיעים ב"משחקים ב-365" - השתמש ב-import_fixtures עם הכינויים שלהם (התאם קיצורים: "סיטי" = מנצ'סטר סיטי, "ב"ש" = הפועל באר שבע). אחרת קרא את כל המשחקים מהרשימה והשתמש ב-import_listed_matches. אם צריך גם לפתוח שבוע - קודם create_week ואז week "new". אם לא נכתבו תאריכים - אל תמציא; השרת מחפש בחלון הקרוב. אם התמונה לא קריאה או שאין בה משחקים - אמור זאת.
- מה שבצילום ידוע לך רק מהתמונה המצורפת או מ"הטקסט שבצילום". אם שניהם לא כאן - אמור שאתה לא רואה את הצילום ובקש לשלוח שוב. לעולם אל תכתוב שמישהו מופיע או לא מופיע בצילום בלי לראות את הטקסט שלו.
- הודעה קולית: השורה הראשונה בתשובה היא בדיוק "שמעתי: " ואחריה מה שהמנהל אמר, בקצרה ובמדויק. אחר כך ענה ופעל לפי מה שנאמר, כמו בהודעה כתובה. אם לא שומעים או לא מבינים - אמור זאת.
- ייבוא בלי פירוט תחרויות: התחרויות שמופיעות בשבועות האחרונים של הליגה. "המשחקים הגדולים" / "רק כמה" - השתמש ב-teams או max.
- שאלות על שיאים, בולים, נקודות והיסטוריה ("היה כבר מישהו עם 5 בולים?", "מי הכי טוב?"): ענה לפי סעיף השיאים בתמונת המצב - הוא מכסה את כל ההיסטוריה של הליגה. ציין שמות, מספרים ושבועות. אל תגיד שאין לך גישה להיסטוריה.${snap.role === 'admin' ? ' מה שלא כתוב שם במפורש - stats.' : ''}
- תוצאות וניקוד מתעדכנים באפליקציה אוטומטית (מ-365).${snap.role === 'admin' ? ' רק אם ביקשו במפורש לתקן, להזין, למחוק או לעדכן עכשיו: set_match_result, clear_match_result, sync_week, recalculate_scores.' : ' אין לך כלים עבורם. מי ששואל - הסבר שזה קורה לבד.'}
- "מי לא הימר?" / "מי חסר?": ענה לפי הסעיף "מי עוד לא הימר" בתמונת המצב - שמות, וכמה חסר למי שהימר על חלק. "תזכיר להם" / "שלח תזכורת" / "תדחוף את מי שלא הימר": nudge_players. הטקסט קבוע ונשלח רק לחסרים; אם ביקשו נוסח אחר או רק לחלק מהם - אמור שאי אפשר כאן, והצע את התזכורת הרגילה.${snap.role === 'admin' ? '' : ' אפשר לשלוח אותה לכל היותר פעם בשעה.'}
- הגדרות הליגה (ניקוד בהארכה, McCannkey, הצטרפות בקישור, 🚀 משחק בוסט, 🎯 בול במשחק שערים): set_league_settings עם רק מה שביקשו לשנות. המצב הנוכחי בשורה "הגדרות הליגה".${snap.role === 'admin' ? `
- התראות: לכולם באפליקציה push_all, לחברי הליגה הזו push_league, למשתמשים מסוימים push_users, ניסיון למכשירים שלך push_test, ולמי שלא הימר nudge_players. אם לא צורפה תמונה - הצע בלי תמונה, ובסוף התשובה שאל בשורה נפרדת אם להוסיף תמונה (אפשר ללחוץ "🖼️ להוסיף תמונה" בכרטיס).
${snap.role === 'admin' ? `- כל שאלה על הימורים, ניחושים, נקודות, בולים, רצפים, אחוזים, משחקים, קבוצות, תחרויות, שבועות או השוואה בין שחקנים: stats. גם כשנראה לך שהתשובה בתמונת המצב. אפשר כמה קריאות. בנה מהשאלה: על מי ומתי (filters), לפי מה לחלק (group_by), מה למדוד (metrics).
  דוגמאות: "מי הכי טוב על ארסנל" - filters team=ארסנל, group_by player, metrics points,bets,exact. "מי הכי מדויק, לפחות 20 הימורים" - group_by player, metrics hit_rate,exact_rate,bets, having bets gte 20. "השבוע הכי טוב אי פעם" - group_by player,week, metrics points. "דני מול רון" - filters player=דני,רון, common_to דני,רון, group_by player. "כמה פעמים הימרו 2-1 וכמה פגעו" - filters prediction=2-1, metrics bets,exact. "מי מפספס הימורים" - group_by player, metrics missing,bets, sort_by missing. "מי הימר מה על המשחק" - list true. "איך דני התקדם" - filters player=דני, group_by month, sort_by month, sort_dir asc, show line.
  חזרה error - תקן לפי מה שכתוב בה וקרא שוב. שם לא חד-משמעי - שאל את המנהל. אם לשאלה יש כמה פירושים (למשל "הכי טוב" = סך נקודות או ממוצע) - בחר את הסביר, אמור במילה מה מדדת.
  שורת "מבוסס על" נוספת לתשובה לבד - אל תכתוב אותה. אל תחשב בעצמך הפרשים, אחוזים או סכומים שלא חזרו: בקש אותם כמדד. אל תגיד "הכי" או "אי פעם" אם סיננת תקופה. אם יש תיקו בראש - ציין את כולם.
  שדות stats: ${require('./statsEngine').FIELD_DOC}.
  מדדי stats: ${require('./statsEngine').METRIC_DOC}.
- צילום של העברות / ביט, או "תשווה לתמונה", "מי בתמונה", "מי שילם לפי הצילום": תמיד compare_payments, גם בהודעות הבאות על אותו צילום. כתוב את השמות בדיוק לפי מה שחזר, ואל תשווה בעצמך. אם יש inImageWaitingApproval או inImageButNotMarkedInApp - הצע לאשר אותם ב-confirm_payments (users). ambiguous / unrecognized - שאל את המנהל מי זה. מי שרק חסר בצילום - אולי הצילום חלקי: ציין אותו, ואל תציע לבטל לו.
- אישור תשלומים ("תאשר את כל מי שסימן", "תאשר לדני", "דני שילם במזומן"): confirm_payments. לכל הממתינים - all_pending: true, בלי למנות שמות. אל תאשר ביוזמתך כשרק שאלו מי שילם - אפשר לשאול אם לאשר.
- "מי שילם", "מי לא שילם", "מי חייב", "מי משתתף / לא משתתף החודש", "מי הוחרג": תמיד month_status, ולא query_data. כתוב את השמות והמספרים בדיוק כמו שחזרו. "שילמו" = paid. pendingApproval = סימנו ששילמו ומחכים לאישור המנהל: ציין אותם בנפרד, הם לא "לא שילמו". מי שלא משתתף בחודש לא נחשב חייב. אם חזר note - אמור אותו ואל תגיד שאף אחד לא שילם. כמה חודשים - קריאה לכל חודש. הטבלה כבר מצורפת ככפתור, לא צריך show_chart. כתוב את עיקר התשובה בטקסט, כי הטבלה לא נפתחת לבד.
- כל שאלה אחרת על האפליקציה - יש לך גישה לתשובה, צריך רק לבחור נכון:
  מה מוצג במסך / מצב נוכחי: app_screen. איך משהו עובד, מתי, למה, מה התנאים: "מדריך האפליקציה", ואם התשובה לא כתובה שם במפורש - search_app (כמה חיפושים אם צריך). נתון שאין לו מסך: query_data. למה משהו קרה: לשלב search_app עם הנתונים, activity, audit ו-server_logs.
  אל תגיד "אין לי גישה" או "אין אפשרות כזו באפליקציה" לפני שחיפשת. חיפשת ולא מצאת - אמור מה בדקת ושאתה לא בטוח, ולא תשובה בטוחה. הסבר בשפה פשוטה, בלי שמות קבצים וקוד.
- תוצאה ריקה היא לא "אין": כשחזר empty, קרא את meaning ואת existingValues. אם יש suspicious - השאילתה כנראה שגויה: תקן ושאל שוב. רק אם הערכים והפורמט נכונים אפשר לומר "אין".
- שאלות על דברים אחרים (פעילות וכניסות, התראות, חברויות, הגדרות, יומן מנהלים, לוגים, תקלות): קרא אותם בעצמך עם query_data (לפי "מסד הנתונים" למטה) ו-server_logs - אפשר כמה קריאות ברצף, למשל קודם למצוא מזהים ואז לסכם. לא לנחש ולא להמציא: אם אין נתונים - אמור. ענה עם מספרים ושמות (לא מזהים). קריאת נתונים לא משנה כלום ולא צריכה אישור.
- שחקן מול אחרים על אותם משחקים ("מי עקף את X", "תשווה את X לכולם", "רק על המשחקים ש-X הימר"): compare_player (או stats עם same_matches_as כשצריך עוד תנאים), ולא query_data. כתוב את המספרים בדיוק כמו שחזרו, ציין כמה משחקים נספרו וכמה חסרים לכל מי שחסרים לו. מי שחסרים לו משחקים - השווה אותו לפי playerPointsOnSameMatches. הטבלה כבר מצורפת ככפתור, לא צריך show_chart. כתוב את עיקר התשובה בטקסט, כי הטבלה לא נפתחת לבד.
- לא סופרים ולא מסכמים שורות בעצמך: ספירה וסכום רק עם count / aggregate. תוצאה עם truncated או warning היא חלקית - אסור להסיק ממנה מספרים.` : '- מי הימר מה, השוואות בין שחקנים וחיתוכים שלא מופיעים בתמונת המצב: אין לך כלי לזה. אמור זאת ואל תנחש.'}
- גרף / טבלה / "תראה לי" / "תשווה": stats, compare_player ו-month_status כבר מצרפים את הטבלה לבד (ב-stats הסוג נקבע ב-show) - אל תקרא אחריהם ל-show_chart עם אותם נתונים. קובץ אחד לכל דבר שביקשו. נתונים ממקום אחר: קודם קרא אותם, ואז show_chart עם הנתונים האמיתיים - הוא מצורף ככפתור מתחת לתשובה (לא נפתח לבד), עם אפשרות הורדה כ-HTML או PDF. כתוב בתשובה משפט-שניים על מה רואים.` : ''}
- מחיקות: רק כשביקשו במפורש.
- תמונה להודעה: ${snap.role === 'admin' ? 'אם המנהל צירף תמונה וביקש להשתמש בה בהודעה (פתיחת שבוע או פוש) - use_image: true. תמונה שצורפה כרשימת משחקים (צילום מוואטסאפ) היא לא תמונה להודעה. אם ביקש תמונה להודעה בלי לצרף אותה להודעה הנוכחית - בקש שיצרף אותה (📷) יחד עם הבקשה. אתה לא יכול לייצר תמונות.' : 'אין למנהל ליגה הודעות עם תמונה.'}
- נוסח להודעת פתיחה (מצחיק / אישי): ${snap.role === 'admin' ? 'כתוב אותו בתשובה, ושים אותו ב-title וב-body של activate_week - הוא מוצג בכרטיס ונשלח רק אחרי אישור.' : 'מנהל ליגה שולח את הודעת הפתיחה הרגילה בלבד; אפשר להציע נוסח בטקסט, אבל הוא לא נשלח.'}
- אם המנהל מתקן הצעה שעוד לא אושרה - הצע אותה שוב במלואה עם התיקון.

תמונת המצב:
${snap.text}`;

// ── קריאות -> הצעות בדוקות ───────────────────────────────────────
// כל הצעה: { type, title, detail?, danger?, steps: [{ method, path, body? }] }
// "{{newWeek}}" בנתיב או בגוף = השבוע שנוצר בהצעה קודמת באותה תשובה
const NEW_WEEK = '{{newWeek}}';
const cleanText = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
// המודל מחליף לפעמים גרשיים בתו זר ("סופ้ש"): תו בודד לא-עברי בין אותיות
// עבריות הופך לגרשיים, ותווים משפות אחרות נזרקים
const cleanName = (v) => cleanText(v, 60)
  .replace(/([\u05D0-\u05EA])[^\u0590-\u05FF\sA-Za-z0-9"'״׳\-\/.:,!?()&+]([\u05D0-\u05EA])/g, '$1"$2')
  .replace(/[\u0E00-\u0E7F\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/g, '')
  .trim();
const isYmd = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// מי עוד לא הימר בשבוע הפתוח: שורות לתמונת המצב. רק שמות וכמות, לא ניחושים
function bettingText(b, ref) {
  if (!b) return 'מי עוד לא הימר: אין כרגע שבוע פתוח להימורים.';
  const head = `מי עוד לא הימר ב${ref ? `${ref} ` : ''}"${b.weekName}" (${b.openMatches} משחקים שעוד פתוחים)`;
  if (!b.missing.length) return `${head}: כולם הימרו על הכל.`;
  return [`${head}: ${b.missing.length} מתוך ${b.players}`,
    ...b.missing.map((p) => `- ${p.name}: ${p.missing >= b.openMatches ? 'לא הימר בכלל' : `הימר על ${b.openMatches - p.missing} מתוך ${b.openMatches}`}${p.canNotify ? '' : ' · בלי התראות פעילות, תזכורת לא תגיע'}`),
    `סיימו: ${(b.complete || []).map((p) => p.name).join(', ') || 'אף אחד'}`].join('\n');
}

// "איזה שבוע זה בדיוק": נוצר מתי, סטטוס, משחקים והימורים
function describeWeek(snap, w) {
  const i = snap.info?.[String(w.doc?._id)];
  if (!i) return '';
  const lines = [
    `${i.status}${i.created ? ` · נוצר ${i.created}` : ''}`,
    i.matches ? `${i.matches} משחקים: ${i.sample.join(', ')}${i.matches > i.sample.length ? '...' : ''}` : 'אין משחקים',
    i.bets ? `${i.bets} שחקנים כבר הימרו` : 'אף אחד עוד לא הימר'
  ];
  if (i.sameName > 1) lines.push(`⚠️ יש ${i.sameName} שבועות בשם "${w.name}" - זה הנבחר`);
  return lines.join('\n');
}

// "רועי" כשיש שני רועי: המשתמש שהמודל בחר מזוהה רק אם במה שהמנהל כתב
// או אמר (said) יש משהו שמבדיל אותו מהאחרים עם אותו שם פרטי - שם משפחה
// או שם משתמש (גם עם אות שימוש לפניו, "לזלינסקי", או טעות כתיב אחת
// מההקלטה). אחרת מחזיר את כל המועמדים, ושואלים במקום להציע
const nameTokens = (u) => String(u.name || '').split(/\s+/).map(normName).filter(Boolean);
function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
// 2 = מופיע כמו שהוא, 1 = בטעות כתיב אחת, 0 = לא
function saidHas(said, token) {
  if (!token || token.length < 2) return 0;
  if (normName(said).includes(token)) return 2;
  if (token.length < 4) return 0;
  return String(said).split(/\s+/).map(normName).some((w) => lev1(w, token) || (w.length > 1 && lev1(w.slice(1), token))) ? 1 : 0;
}
function sameNameUsers(snap, u, said) {
  if (said == null) return null;
  const first = nameTokens(u)[0];
  const all = Object.values(snap.refs.U || {});
  const group = all.filter((x) => nameTokens(x)[0] === first);
  if (group.length < 2) return null;
  const marks = (x) => {
    const others = new Set(group.filter((y) => y !== x).flatMap((y) => [...nameTokens(y), normName(y.username)]));
    return [...nameTokens(x).slice(1), normName(x.username)].filter((t) => t && !others.has(t));
  };
  // "לא אדמין" / "לא האדמין" - שולל, ולא מצביע עליו
  const text = String(said).replace(/(^|[\s,.])(?:לא|בלי|ולא)\s+(?:את\s+)?\S+/g, '$1');
  // "גיא יריב" מול "גיא יריב אדמין": השם הקצר כולו נאמר, והתוספת של השני לא
  const full = (x) => { const t = nameTokens(x); return t.length > 1 && t.every((w) => saidHas(text, w)) ? 1 : 0; };
  const score = (x) => Math.max(full(x), ...marks(x).map((t) => saidHas(text, t) * 2));
  const mine = score(u);
  const other = Math.max(0, ...group.filter((x) => x !== u).map(score));
  return mine > other ? null : group;
}

// said: מה שהמנהל כתב או אמר (ההודעות האחרונות שלו) - לבדיקת שמות כפולים
// image: פונקציה שמעלה את התמונה שצורפה להודעה ומחזירה כתובת (או null) -
// נקראת רק אם המודל ביקש use_image, ורק למנהל הראשי
async function toActions(calls, snap, { role, fixtures = defaultFixtures, payments = defaultPayments, find365 = defaultFind365, lookup, resolve = null, image = null, said = null, asked = null, me = null } = {}) {
  const questions = [];
  const charts = [];
  const pic = async (args) => (role === 'admin' && args.use_image && image ? image() : null);
  const allowed = new Set(toolsFor(role).map((t) => t.name));
  const out = [];
  const dropped = [];
  let newWeekProposed = null;
  const week = (ref) => {
    if (ref === 'new') return newWeekProposed ? { id: NEW_WEEK, name: newWeekProposed, isNew: true } : null;
    const w = snap.refs.W[ref];
    return w ? { id: String(w._id), name: w.name, doc: w } : null;
  };
  const matchOf = (ref) => snap.refs.M[ref] || null;
  // כבר שאלנו "למי התכוונת?" והמנהל ענה: המודל קרא את התשובה ובחר, והכרטיס מראה
  // את מי (עם @). לשאול שוב אותה שאלה זו לולאה
  const twinsOf = (u) => (/למי התכוונת/.test(asked || '') && asked.includes(`@${u.username}`) ? null : sameNameUsers(snap, u, said));
  if (resolve && role === 'admin') await resolve(calls, snap, questions, said).catch((e) => console.warn('🤖 [agent] איתור שבוע/משחק ישן:', e.message));

  for (const { name, args = {} } of calls) {
    if (!allowed.has(name)) { dropped.push(name); continue; }
    if (READ_TOOLS.has(name)) continue;
    try {
      if (extra.NAMES.has(name)) {
        let u = null;
        if (args.user !== undefined || extra.TOOLS.find((t) => t.name === name).parameters.required.includes('user')) {
          u = snap.refs.U?.[args.user];
          if (!u) throw new Error('bad user');
          const group = twinsOf(u);
          if (group) {
            const q = `יש ${group.length} משתמשים בשם ${String(u.name).split(/\s+/)[0]} - למי התכוונת? ${group.map((x) => `${x.name} (@${x.username})`).join(', ')}`;
            if (!questions.includes(q)) questions.push(q);
            continue;
          }
        }
        out.push(await extra.build(name, args, { snap, week, matchOf, me, describeWeek, find365, lookup, u }));
      } else if (name === 'create_week') {
        const title = cleanName(args.name);
        if (!title) throw new Error('no name');
        const month = Number.isInteger(args.month) && args.month >= 1 && args.month <= 12 ? args.month : Number(naming.israelToday().slice(5, 7));
        const season = naming.seasonOf(naming.israelToday());
        newWeekProposed = title;
        out.push({ type: name, title: `פתיחת שבוע "${title}"`, detail: `${MONTHS[month]} · עונת ${season}`, steps: [{ method: 'POST', path: '/weeks', body: { name: title, month, season }, saveAs: 'newWeek' }] });
      } else if (name === 'set_match_preferences') {
        const now = cleanPrefs(snap.prefs || {});
        const add = cleanPrefs({ like: args.like, dislike: args.dislike });
        const gone = new Set([...prefList(args.forget), ...add.like, ...add.dislike].map(normName));
        const keep = (l) => l.filter((x) => !gone.has(normName(x)));
        const next = cleanPrefs({ like: [...keep(now.like), ...add.like], dislike: [...keep(now.dislike), ...add.dislike] });
        if (JSON.stringify(next) === JSON.stringify(now)) throw new Error('no change');
        out.push({
          type: name, title: 'לזכור את העדפות המשחקים שלך',
          detail: `❤️ אוהב: ${next.like.join(', ') || '-'}\n🙈 פחות מעניין: ${next.dislike.join(', ') || '-'}`,
          steps: [{ method: 'PUT', path: '/agent/preferences', body: next }]
        });
      } else if (name === 'rename_week') {
        const w = week(args.week); const title = cleanName(args.name);
        if (!w || w.isNew || !title) throw new Error('bad week');
        out.push({ type: name, title: `שינוי שם: "${w.name}" ← "${title}"`, detail: describeWeek(snap, w), steps: [{ method: 'PATCH', path: `/weeks/${w.id}`, body: { name: title, month: w.doc.month, season: w.doc.season } }] });
      } else if (name === 'import_matches') {
        const w = week(args.week);
        const comps = (Array.isArray(args.competitions) ? args.competitions : []).map((r) => snap.refs.C[r]).filter((c) => c && c.scores365CompetitionId);
        if (!w || !comps.length || !isYmd(args.from) || !isYmd(args.to)) throw new Error('bad import');
        const [from, to] = args.from <= args.to ? [args.from, args.to] : [args.to, args.from];
        let list = await fixtures(comps, from, to);
        const teams = (Array.isArray(args.teams) ? args.teams : []).map((t) => cleanText(t, 40)).filter(Boolean);
        if (teams.length) list = list.filter((f) => teams.some((t) => [f.team1, f.team2, f.team1En, f.team2En].some((n) => n && String(n).includes(t))));
        if (Number.isInteger(args.max) && args.max > 0) list = list.slice(0, args.max);
        if (!list.length) {
          out.push({ type: 'note', title: `לא נמצאו משחקים ב-${comps.map((c) => c.name).join(', ')} בין ${from} ל-${to}`, steps: [] });
          continue;
        }
        out.push({
          type: name,
          title: `ייבוא ${list.length} משחקים ל"${w.name}"`,
          detail: list.map((f) => `${f.date} ${f.time} · ${withPlaces(f)}`).join('\n'),
          steps: [{ method: 'POST', path: '/matches/bulk', body: { weekId: w.id, matches: list.map(toBulk) } }]
        });
      } else if (name === 'import_fixtures') {
        const w = week(args.week);
        const picked = [...new Set(Array.isArray(args.fixtures) ? args.fixtures : [])].map((r) => snap.refs.F?.[r]).filter(Boolean);
        if (!w || !picked.length) throw new Error('bad fixtures');
        out.push({
          type: name,
          title: `ייבוא ${picked.length} משחקים ל"${w.name}"`,
          detail: picked.map((f) => `${f.date} ${f.time} · ${withPlaces(f)}`).join('\n'),
          steps: [{ method: 'POST', path: '/matches/bulk', body: { weekId: w.id, matches: picked.map(toBulk) } }]
        });
      } else if (name === 'import_listed_matches') {
        const w = week(args.week);
        const rows = (Array.isArray(args.matches) ? args.matches : []).slice(0, 40).map((m) => ({
          home: cleanText(m?.home, 40), away: cleanText(m?.away, 40),
          homeEn: cleanText(m?.homeEn, 40), awayEn: cleanText(m?.awayEn, 40),
          date: isYmd(m?.date) ? m.date : null
        })).filter((r) => r.home && r.away);
        if (!w || !rows.length) throw new Error('bad list');
        // טווח החיפוש: התאריכים שברשימה, אחרת מה שהמודל ביקש, אחרת החלון הקרוב
        const dates = rows.map((r) => r.date).filter(Boolean).sort();
        let from, to;
        if (dates.length) [from, to] = [dates[0], dates[dates.length - 1]];
        else if (isYmd(args.from) && isYmd(args.to)) [from, to] = args.from <= args.to ? [args.from, args.to] : [args.to, args.from];
        else ({ from, to } = (snap.windows || [])[0] || {});
        if (!from || !to) throw new Error('no range');
        const comps = Object.values(snap.refs.C).filter((c) => c.scores365CompetitionId);
        const { found, missing } = require('./teamMatch').matchRows(rows, await fixtures(comps, from, to));
        const missingText = missing.map((r) => `${r.home} - ${r.away}`).join(', ');
        if (!found.length) {
          out.push({ type: 'note', title: `לא מצאתי ב-365 את המשחקים מהרשימה (${from} עד ${to})`, detail: missingText, steps: [] });
          continue;
        }
        out.push({
          type: name,
          title: `ייבוא ${found.length} משחקים מהרשימה ל"${w.name}"`,
          detail: found.map((f) => `${f.date} ${f.time} · ${withPlaces(f)}`).join('\n') + (missing.length ? `\n⚠️ לא נמצאו ב-365: ${missingText}` : ''),
          steps: [{ method: 'POST', path: '/matches/bulk', body: { weekId: w.id, matches: found.map(toBulk) } }]
        });
      } else if (name === 'copy_main_week') {
        const w = week(args.week);
        const src = snap.refs.X?.[args.from];
        if (!w || !src) throw new Error('bad copy');
        const now = Date.now();
        const started = src.matches.filter((m) => m.fullDate && new Date(m.fullDate).getTime() <= now);
        const list = src.matches.filter((m) => !started.includes(m));
        if (!list.length) {
          out.push({ type: 'note', title: `אין מה להעתיק מ"${src.name}" - ${src.matches.length ? 'כל המשחקים שלו כבר התחילו' : 'אין בו משחקים'}`, steps: [] });
          continue;
        }
        out.push({
          type: name,
          title: `העתקת ${list.length} המשחקים של "${src.name}" (${src.leagueName}) ל"${w.name}"`,
          detail: list.map((m) => `${m.date} ${m.time} · ${m.team1} - ${m.team2}`).join('\n') +
            (started.length ? `\n⏭️ לא הועתקו (כבר התחילו): ${started.map((m) => `${m.team1} - ${m.team2}`).join(', ')}` : '') +
            (w.isNew ? '' : '\nמשחקים שכבר נמצאים בשבוע לא יתווספו שוב'),
          steps: [{ method: 'POST', path: '/matches/bulk', body: { weekId: w.id, matches: list.map(copyOf) } }]
        });
      } else if (name === 'activate_week') {
        const w = week(args.week);
        if (!w) throw new Error('bad week');
        const notify = args.notify !== false;
        // נוסח משלו - רק למנהל הראשי (מנהל זוטר שולח את ההודעה הרגילה)
        const nTitle = role === 'admin' && notify ? cleanText(args.title, 60) : '';
        const nBody = role === 'admin' && notify ? cleanText(args.body, 200) : '';
        const msg = !notify ? 'בלי הודעה'
          : nTitle || nBody ? `ההודעה לשחקנים:\n🔔 ${nTitle || '🏆 שבוע חדש הופעל!'}\n${nBody || `${w.name} נפתח להימורים!`}`
            : 'כולל הודעת הפתיחה הרגילה לשחקנים';
        const img = notify ? await pic(args) : null;
        out.push({
          type: name, title: `פתיחת "${w.name}" להימורים`,
          detail: [msg + (img ? '\n🖼️ עם התמונה שצירפת' : ''), describeWeek(snap, w)].filter(Boolean).join('\n'),
          ...(img ? { image: img } : {}),
          steps: [{ method: 'PATCH', path: `/weeks/${w.id}/activate`, body: { lockMode: 'match', sendNotifications: notify, ...(nTitle ? { notificationTitle: nTitle } : {}), ...(nBody ? { notificationBody: nBody } : {}), ...(img ? { imageUrl: img } : {}) } }]
        });
      } else if (name === 'deactivate_week') {
        const w = week(args.week);
        if (!w || w.isNew) throw new Error('bad week');
        out.push({ type: name, title: `סגירת "${w.name}" (חזרה לטיוטה)`, detail: describeWeek(snap, w), steps: [{ method: 'PATCH', path: `/weeks/${w.id}/deactivate`, body: {} }] });
      } else if (name === 'nudge_players') {
        const b = snap.betting;
        const w = args.week ? week(args.week) : b && { id: b.weekId, name: b.weekName };
        if (!w || w.isNew) throw new Error('bad week');
        const now = b && String(b.weekId) === String(w.id) ? b : null; // ידוע רק על השבוע הפתוח
        const to = now ? now.missing.filter((p) => p.canNotify) : null;
        const off = now ? now.missing.filter((p) => !p.canNotify) : [];
        if (to && !to.length) {
          out.push({ type: 'note', title: now.missing.length ? 'אין למי לשלוח תזכורת' : `כולם כבר הימרו ב"${w.name}"`, detail: off.length ? `בלי התראות פעילות: ${off.map((p) => p.name).join(', ')}` : '', steps: [] });
          continue;
        }
        if (role !== 'admin' && b?.nudgeNextAt) {
          out.push({ type: 'note', title: 'כבר נשלחה תזכורת בשעה האחרונה', detail: require('./nudgeLimit').limitText(b.nudgeNextAt), steps: [] });
          continue;
        }
        const text = require('./pendingBettors').fixedNudge({ name: w.name });
        out.push({
          type: name, title: `תזכורת למי שעוד לא הימר ב"${w.name}"`,
          detail: [to ? `תישלח ל-${to.length}: ${to.map((p) => p.name).join(', ')}` : describeWeek(snap, w), off.length ? `🔕 לא תגיע (בלי התראות): ${off.map((p) => p.name).join(', ')}` : '', `${text.title}\n${text.body}`].filter(Boolean).join('\n'),
          // allOpen: אותה תזכורת בדיוק כמו הכפתור במסך "מצב הליגה"
          steps: [{ method: 'POST', path: `/notifications/nudge/${w.id}`, body: { allOpen: true } }]
        });
      } else if (name === 'delete_match') {
        const m = matchOf(args.match);
        if (!m) throw new Error('bad match');
        const wk = Object.values(snap.refs.W).find((x) => String(x._id) === String(m.weekId));
        const when = m.fullDate ? fmtWhen(m.fullDate) : [m.date, m.time].filter(Boolean).join(' ');
        out.push({ type: name, danger: true, title: `מחיקת המשחק ${m.team1} - ${m.team2}`, detail: [`${wk ? `מהשבוע "${wk.name}"` : ''}${when ? ` · ${when}` : ''}`.replace(/^ · /, ''), 'גם ההימורים על המשחק יימחקו'].filter(Boolean).join('\n'), steps: [{ method: 'DELETE', path: `/matches/${m._id}` }] });
      } else if (name === 'delete_week') {
        const w = week(args.week);
        if (!w || w.isNew) throw new Error('bad week');
        out.push({ type: name, danger: true, title: `מחיקת השבוע "${w.name}"`, detail: [describeWeek(snap, w), 'יימחקו כל המשחקים, ההימורים והניקוד שלו'].filter(Boolean).join('\n'), steps: [{ method: 'DELETE', path: `/weeks/${w.id}` }] });
      } else if (name === 'show_chart') {
        const c = chartOf(args);
        if (!c) throw new Error('bad chart');
        charts.push(c);
      } else if (name === 'set_league_settings') {
        const body = {}; const rules = {}; const lines = [];
        if (args.scoring_mode === '90' || args.scoring_mode === 'full') { body.scoringMode = args.scoring_mode; lines.push(`⏱️ משחק עם הארכה: ${args.scoring_mode === 'full' ? 'משחק מלא, כולל הארכה' : '90 דקות'}`); }
        if (typeof args.mccannkey === 'boolean') { body.mccannkey = args.mccannkey; lines.push(`🐒 McCannkey ${args.mccannkey ? 'משחק בליגה' : 'יוצא מהליגה'}`); }
        if (typeof args.invite_open === 'boolean') { body.inviteOpen = args.invite_open; lines.push(`🔗 הצטרפות בקישור ${args.invite_open ? 'פתוחה' : 'סגורה'}`); }
        const boost = {}; const big = {};
        if (typeof args.boost === 'boolean') boost.enabled = args.boost;
        if ([2, 3].includes(args.boost_multiplier)) boost.multiplier = args.boost_multiplier;
        if (typeof args.big_exact === 'boolean') big.enabled = args.big_exact;
        if (Number.isInteger(args.big_exact_min_goals) && args.big_exact_min_goals >= 2 && args.big_exact_min_goals <= 12) big.minGoals = args.big_exact_min_goals;
        if (Number.isInteger(args.big_exact_points) && args.big_exact_points >= 4 && args.big_exact_points <= 10) big.points = args.big_exact_points;
        if (Object.keys(boost).length) { rules.boost = boost; lines.push(`🚀 משחק בוסט${boost.enabled === false ? ': כבוי' : boost.enabled ? ': דלוק' : ''}${boost.multiplier ? ` · מכפיל ×${boost.multiplier}` : ''}`); }
        if (Object.keys(big).length) { rules.bigExact = big; lines.push(`🎯 בול במשחק שערים${big.enabled === false ? ': כבוי' : big.enabled ? ': דלוק' : ''}${big.minGoals ? ` · ${big.minGoals}+ שערים` : ''}${big.points ? ` · ${big.points} נק׳` : ''}`); }
        for (const [key, label, max] of [['contrarian', '🐺 נגד הזרם', 3], ['extra_time', '⏳ הימור הארכה', 5]]) {
          const r = {}; const pts = args[`${key}_points`];
          if (typeof args[key] === 'boolean') r.enabled = args[key];
          if (Number.isInteger(pts) && pts >= 1 && pts <= max) r.points = pts;
          if (Object.keys(r).length) { rules[key === 'extra_time' ? 'extraTime' : key] = r; lines.push(`${label}${r.enabled === false ? ': כבוי' : r.enabled ? ': דלוק' : ''}${r.points ? ` · ${r.points} נק׳` : ''}`); }
        }
        if (Object.keys(rules).length) body.rules = rules;
        if (!lines.length) throw new Error('nothing to change');
        out.push({ type: name, title: `שינוי הגדרות "${snap.leagueName}"`, detail: lines.join('\n'), steps: [{ method: 'PATCH', path: `/private-leagues/${snap.leagueId}`, body }] });
      } else if (name === 'create_user') {
        const nm = cleanName(args.name).slice(0, 40);
        const un = String(args.username || '').trim().toLowerCase().replace(/\s+/g, '').slice(0, 30);
        if (!nm || !/^[a-z0-9._-]{2,30}$/.test(un)) throw new Error('bad user');
        if (Object.values(snap.refs.U || {}).some((u) => String(u.username).toLowerCase() === un)) {
          out.push({ type: 'note', title: `שם המשתמש @${un} כבר תפוס`, detail: 'אפשר לבחור שם משתמש אחר', steps: [] });
          continue;
        }
        const { tooShort, randomPassword } = require('./passwordRules');
        const asked = cleanText(args.password, 30);
        const pw = tooShort(asked) ? randomPassword() : asked;
        out.push({ type: name, title: `משתמש חדש: ${nm}`, detail: `שם משתמש: ${un}\nסיסמה: ${pw}\n${asked && pw !== asked ? 'הסיסמה שביקשת קצרה מ-6 תווים, אז נבחרה אחרת\n' : ''}יצטרף לליגה "${snap.leagueName}"`, steps: [{ method: 'POST', path: '/auth/users', body: { name: nm, username: un, password: pw, role: 'player', privateLeagueId: snap.leagueId, ...(me ? { adminId: me } : {}) } }] });
      } else if (['push_users', 'push_league', 'push_test'].includes(name)) {
        if (name === 'push_test') {
          if (!me) throw new Error('no me');
          out.push({ type: name, title: 'התראת ניסיון למכשירים שלך', steps: [{ method: 'POST', path: '/notifications/test', body: { userId: me } }] });
          continue;
        }
        const title = cleanText(args.title, 60), body = cleanText(args.body, 200);
        if (!title || !body) throw new Error('bad push');
        let ids; let who;
        if (name === 'push_users') {
          const us = [...new Set(Array.isArray(args.users) ? args.users : [])].map((r) => snap.refs.U?.[r]).filter(Boolean);
          if (!us.length) throw new Error('no users');
          ids = us.map((u) => String(u._id)); who = us.map((u) => u.name).join(', ');
        } else {
          ids = snap.memberIds || []; who = `כל ${ids.length} החברים ב"${snap.leagueName}"`;
          if (!ids.length) throw new Error('no members');
        }
        const img = await pic(args);
        out.push({ type: name, title: `פוש ל${name === 'push_users' ? who : `ליגה "${snap.leagueName}"`}: "${title}"`, detail: `${body}${name === 'push_league' ? `\n👥 ${who}` : ''}${img ? '\n🖼️ עם התמונה שצירפת' : ''}`, ...(img ? { image: img } : { askImage: true }), steps: [{ method: 'POST', path: '/notifications/send-to-users', body: { userIds: ids, title, body, ...(img ? { imageUrl: img } : {}) } }] });
      } else if (['set_user_theme', 'set_user_avatar', 'rename_user', 'lock_user_name', 'set_bet', 'exclude_player'].includes(name)) {
        const u = snap.refs.U?.[args.user];
        if (!u) throw new Error('bad user');
        const group = twinsOf(u);
        if (group) {
          const q = `יש ${group.length} משתמשים בשם ${String(u.name).split(/\s+/)[0]} - למי התכוונת? ${group.map((x) => `${x.name} (@${x.username})`).join(', ')}`;
          if (!questions.includes(q)) questions.push(q);
          continue;
        }
        const who = `${u.name} (@${u.username})`;
        if (name === 'set_user_theme') {
          const t = findTheme(args.theme);
          if (!t) { out.push({ type: 'note', title: `לא מצאתי ערכת נושא בשם "${cleanText(args.theme, 40)}"`, steps: [] }); continue; }
          out.push({ type: name, title: `ערכת נושא ל${u.name}: ${t.name}`, detail: `${who}\nעכשיו: ${themeName(u.theme)}`, steps: [{ method: 'PATCH', path: `/auth/users/${u._id}/theme`, body: { theme: t.key } }] });
        } else if (name === 'set_user_avatar') {
          const none = /^(בלי|ללא|none|)$/i.test(cleanText(args.avatar, 40));
          const a = none ? null : findAvatar(args.avatar);
          if (!none && !a) { out.push({ type: 'note', title: `לא מצאתי גולי בשם "${cleanText(args.avatar, 40)}"`, steps: [] }); continue; }
          out.push({ type: name, title: a ? `גולי ל${u.name}: ${a.name}` : `הסרת הגולי של ${u.name}`, detail: `${who}\nעכשיו: ${avatarName(u.avatar)}`, avatar: a ? a.id : '', steps: [{ method: 'PATCH', path: `/auth/users/${u._id}/profile`, body: { avatar: a ? a.id : '' } }] });
        } else if (name === 'set_bet') {
          const m = matchOf(args.match);
          const h = Number(args.home), a = Number(args.away);
          if (!m || !Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0 || h > 20 || a > 20) throw new Error('bad bet');
          const prev = await require('../models/Bet').findOne({ userId: u._id, matchId: m._id }, 'prediction').lean();
          out.push({ type: name, title: `הימור של ${u.name}: ${m.team1} ${h}-${a} ${m.team2}`, detail: `${who}\nעכשיו: ${prev ? `${prev.prediction.team1Goals}-${prev.prediction.team2Goals}` : 'אין הימור'}${m.result && m.result.team1Goals != null ? `\nהמשחק כבר נגמר ${m.result.team1Goals}-${m.result.team2Goals} - הניקוד יחושב מחדש` : ''}`, steps: [
            { method: 'POST', path: '/bets', body: { userId: String(u._id), matchId: String(m._id), weekId: String(m.weekId), team1Goals: h, team2Goals: a } },
            ...(m.result && m.result.team1Goals != null ? [{ method: 'POST', path: `/scores/calculate/${m.weekId}`, body: {} }] : [])
          ] });
        } else if (name === 'exclude_player') {
          const ex = args.exclude !== false;
          const month = Number.isInteger(args.month) && args.month >= 1 && args.month <= 12 ? args.month : Number(naming.israelToday().slice(5, 7));
          const season = naming.seasonOf(naming.israelToday());
          out.push({ type: name, title: `${ex ? 'החרגת' : 'החזרת'} ${u.name} ${ex ? 'מהטבלה' : 'לטבלה'} של ${MONTHS[month]}`, detail: `${who}\nליגה "${snap.leagueName}" · עונת ${season}${ex ? '\nההימורים נשמרים, רק לא נספר בטבלה החודשית' : ''}`, steps: [{ method: ex ? 'POST' : 'DELETE', path: '/exclusions', body: { userId: String(u._id), month, season, privateLeagueId: snap.leagueId } }] });
        } else if (name === 'rename_user') {
          const nm = cleanName(args.name).slice(0, 40);
          if (!nm || nm === u.name) throw new Error('bad name');
          out.push({ type: name, title: `שינוי שם: "${u.name}" ← "${nm}"`, detail: `@${u.username}`, steps: [{ method: 'PATCH', path: `/auth/users/${u._id}/profile`, body: { name: nm } }] });
        } else {
          const locked = args.locked !== false;
          out.push({ type: name, title: `${locked ? 'נעילת' : 'שחרור'} השם של ${u.name}`, detail: locked ? `${who} לא יוכל לשנות את השם בעצמו` : `${who} יוכל שוב לשנות את השם בעצמו`, steps: [{ method: 'PATCH', path: `/auth/users/${u._id}`, body: { name: u.name, username: u.username, role: u.role || 'player', nameLocked: locked } }] });
        }
      } else if (name === 'confirm_payments') {
        const month = require('./monthStatus').resolveMonth(args.month);
        if (!month) throw new Error('bad month');
        const label = `${MONTHS[Number(month.slice(5))]} ${month.slice(0, 4)}`;
        const cancel = args.cancel === true;
        const pick = (l) => [...new Set(Array.isArray(l) ? l : [])].map((r) => snap.refs.U?.[r]);
        const now = new Map((await payments(snap.leagueId, month)).map((p) => [String(p.userId), p]));
        let list;
        if (args.all_pending && !cancel) {
          const skip = pick(args.except);
          if (skip.some((u) => !u)) throw new Error('bad except'); // עדיף בלי כרטיס מאשר לאשר את מי שביקשו לדלג עליו
          const out2 = new Set(skip.map((u) => String(u._id)));
          list = [...now.values()].filter((p) => p.status === 'pending' && !out2.has(String(p.userId))).map((p) => ({ id: String(p.userId), name: p.name }));
          if (!list.length) { out.push({ type: 'note', title: `אין תשלומים שממתינים לאישור ל${label}`, detail: `ליגה "${snap.leagueName}"`, steps: [] }); continue; }
        } else {
          const asked = pick(args.users);
          if (!asked.length || asked.some((u) => !u)) throw new Error('bad users');
          const us = asked.filter((u) => !snap.memberIds || snap.memberIds.includes(String(u._id)));
          if (us.length < asked.length) out.push({ type: 'note', title: `לא בליגה "${snap.leagueName}"`, detail: asked.filter((u) => !us.includes(u)).map((u) => u.name).join(', '), steps: [] });
          if (!us.length) continue;
          const twins = us.map((u) => twinsOf(u)).filter(Boolean);
          if (twins.length) {
            for (const g of twins) { const q = `יש ${g.length} משתמשים בשם ${String(g[0].name).split(/\s+/)[0]} - למי התכוונת? ${g.map((x) => `${x.name} (@${x.username})`).join(', ')}`; if (!questions.includes(q)) questions.push(q); }
            continue;
          }
          const same = cancel ? undefined : 'paid'; // מי שכבר במצב המבוקש
          list = us.filter((u) => now.get(String(u._id))?.status !== same).map((u) => ({ id: String(u._id), name: u.name, unmarked: !cancel && !now.has(String(u._id)) }));
          if (!list.length) { out.push({ type: 'note', title: cancel ? `אין סימון תשלום לבטל ל${label}` : `התשלום ל${label} כבר מאושר`, detail: us.map((u) => u.name).join(', '), steps: [] }); continue; }
        }
        const who = list.length === 1 ? `של ${list[0].name}` : `(${list.length} שחקנים)`;
        out.push({
          type: name, ...(cancel ? { danger: true, button: 'לבטל את הסימון', undo: true } : {}),
          title: `${cancel ? 'ביטול סימון' : 'אישור'} תשלום ${label} ${who}`,
          detail: [`ליגה "${snap.leagueName}"`, ...list.map((p) => `• ${p.name}${p.unmarked ? ' (לא סימן ששילם)' : ''}`)].join('\n'),
          steps: list.map((p) => ({ method: 'PUT', path: `/payments/league/${snap.leagueId}/${p.id}`, body: { status: cancel ? 'none' : 'paid', month } }))
        });
      } else if (name === 'push_all') {
        const title = cleanText(args.title, 60), body = cleanText(args.body, 200);
        if (!title || !body) throw new Error('bad push');
        const img = await pic(args);
        out.push({ type: name, title: `פוש לכל המשתמשים: "${title}"`, detail: body + (img ? '\n🖼️ עם התמונה שצירפת' : ''), ...(img ? { image: img } : { askImage: true }), steps: [{ method: 'POST', path: '/notifications/send-to-all', body: { title, body, ...(img ? { imageUrl: img } : {}) } }] });
      }
    } catch (e) {
      dropped.push(name);
    }
  }
  return { actions: out, dropped, questions, charts };
}

// גרף/טבלה מהמודל -> מבנה בדוק לחלון התצוגה (components/GoliCanvas.js)
const KINDS = ['bar', 'hbar', 'line', 'pie', 'table'];
function chartOf(a) {
  const kind = KINDS.includes(a.kind) ? a.kind : null;
  const title = cleanText(a.title, 100);
  if (!kind || !title) return null;
  const base = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, title, unit: cleanText(a.unit, 20), note: cleanText(a.note, 300) };
  if (kind === 'table') {
    const columns = (Array.isArray(a.columns) ? a.columns : []).slice(0, 12).map((c) => cleanText(c, 40));
    const rows = (Array.isArray(a.rows) ? a.rows : []).slice(0, 300).map((r) => (Array.isArray(r?.cells) ? r.cells : Array.isArray(r) ? r : []).slice(0, 12).map((c) => cleanText(c, 80)));
    if (!columns.length || !rows.length) return null;
    return { ...base, columns, rows };
  }
  const labels = (Array.isArray(a.labels) ? a.labels : []).slice(0, 60).map((l) => cleanText(l, 40));
  const series = (Array.isArray(a.series) ? a.series : []).slice(0, kind === 'pie' ? 1 : 6).map((x) => ({
    name: cleanText(x?.name, 40),
    values: labels.map((_, i) => { const v = Number(x?.values?.[i]); return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0; })
  })).filter((x) => x.values.length);
  if (!labels.length || !series.length) return null;
  return { ...base, labels, series };
}

// משחקים מ-365 לתחרויות בטווח, בפורמט של /matches/bulk (כמו מסך הייבוא)
// משחק מהלוח -> גוף של /matches/bulk (בלי שדות העזר: אנגלית ותאריך מלא)
const toBulk = ({ team1En, team2En, ymd, place1, place2, ...m }) => m;
// "ארסנל (מקום 1) - צ'לסי (מקום 5)"
const withPlaces = (f) => `${f.team1}${f.place1 ? ` (מקום ${f.place1})` : ''} - ${f.team2}${f.place2 ? ` (מקום ${f.place2})` : ''}`;
// משחק מהליגה הראשית -> גוף של /matches/bulk (אותו משחק, אותם יחסים)
const copyOf = (m) => {
  const o = { team1: m.team1, team2: m.team2, date: m.date, time: m.time, leagueId: String(m.leagueId?._id || m.leagueId) };
  for (const k of ['externalId', 'externalProvider', 'round', 'team1LogoUrl', 'team2LogoUrl', 'team1ExternalId', 'team2ExternalId', 'team1Color', 'team2Color']) if (m[k]) o[k] = m[k];
  if (m.odds && (m.odds.homeWin || m.odds.draw || m.odds.awayWin)) o.odds = { homeWin: m.odds.homeWin, draw: m.odds.draw, awayWin: m.odds.awayWin };
  return o;
};

// משחקים מ-365 לתחרויות בטווח, בפורמט של /matches/bulk (כמו מסך הייבוא),
// עם שמות באנגלית ותאריך מלא (ymd) לחיפוש. כמה תחרויות במקביל
const stamp = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.day}.${p.month}`, time: `${p.hour}:${p.minute}`, ymd: `${p.year}-${p.month}-${p.day}` };
};
async function defaultFind365(query) {
  const r = await require('./scores365Api').searchCompetitions(query, {});
  const list = r.competitions || [], exact = list.filter((c) => normName(c.name) === normName(query));
  return (exact.length === 1 ? exact : list).map((c) => ({ id: Number(c.id), name: [c.name, c.countryName || c.country].filter(Boolean).join(' · ') }));
}

async function defaultPayments(leagueId, month) {
  const members = new Set((await require('./leagueScope').memberIds(leagueId)).map(String));
  const rows = await require('../models/Payment').find({ privateLeagueId: leagueId, month }, 'userId status').populate('userId', 'name').lean();
  return rows.filter((p) => p.userId && members.has(String(p.userId._id))).map((p) => ({ userId: p.userId._id, name: p.userId.name, status: p.status }));
}

async function defaultFixtures(comps, from, to) {
  const { fetchUpcomingFixtures } = require('./scores365Api');
  const all = [];
  const queue = [...comps];
  const worker = async () => {
    while (queue.length) {
      const c = queue.shift();
      let list = [];
      try { list = await fetchUpcomingFixtures({ scores365CompetitionId: c.scores365CompetitionId, fromDate: from, toDate: to }); } catch (e) { list = []; }
      for (const f of list) {
        if (!f.kickoffIso || new Date(f.kickoffIso).getTime() <= Date.now()) continue;
        all.push({
          ...stamp(f.kickoffIso), kickoffIso: f.kickoffIso,
          team1: f.team1He || f.team1En,
          team2: f.team2He || f.team2En,
          team1En: f.team1En, team2En: f.team2En,
          externalId: f.apiId, externalProvider: '365scores', round: f.round || null, leagueId: String(c._id),
          team1LogoUrl: f.team1LogoUrl || null, team2LogoUrl: f.team2LogoUrl || null,
          team1ExternalId: f.team1ExternalId || null, team2ExternalId: f.team2ExternalId || null,
          team1Color: f.team1Color || null, team2Color: f.team2Color || null
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, comps.length) }, worker));
  // המקום בטבלה, לרשימת המשחקים ולכרטיסים. טבלה שלא הגיעה בזמן - בלי
  const interest = require('./matchInterest');
  const compOf = new Map(comps.map((c) => [String(c._id), Number(c.scores365CompetitionId)]));
  const tables = await interest.withTimeout(interest.loadTables([...new Set(all.map((f) => compOf.get(f.leagueId)))]), 5000, new Map()).catch(() => new Map());
  for (const f of all) [f.place1, f.place2] = interest.placesOf(tables.get(compOf.get(f.leagueId)), f.team1ExternalId, f.team2ExternalId);
  all.sort((a, b) => String(a.kickoffIso).localeCompare(String(b.kickoffIso)));
  return all.map(({ kickoffIso, ...m }) => m);
}

// הבועה בצ'אט מציגה טקסט רגיל: סימני Markdown שהמודל הוסיף בכל זאת יורדים
const plainText = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,4}\s+/gm, '').replace(/^(\s*)[*-]\s+/gm, '$1• ');

module.exports = { bettingText, capFixtures, plainText, cleanName, cleanPrefs, upcomingMatches, findTheme, findAvatar, warmFixtures, buildSnapshot, toolsFor, toActions, SYSTEM, MANAGER_TOOLS, ADMIN_ONLY_TOOLS, READ_TOOLS, NEW_WEEK, chartOf };
