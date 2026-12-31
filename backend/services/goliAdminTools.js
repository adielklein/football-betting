// 🛠️ הכלים של רובוגול לכל מה שהמנהל הראשי יכול לעשות במסכים ואין לו כלי ב-goliAgent.js.
// כל כלי הוא הצעה: כרטיס עם הנתיב שהמסך עצמו משתמש בו (אותן הרשאות ובדיקות),
// ורק לחיצה של המנהל מבצעת. מחיקות ושינויי הרשאה - danger, עם אישור נוסף.
//
// נשאר בכוונה בלי כלי: כניסה בשם משתמש אחר, קישור חשבונות והחלפת הסיסמה של
// המנהל עצמו (פעולות של המכשיר והחשבון), ותמונת ליגה (העלאת קובץ).
const S = (description) => ({ type: 'STRING', description });
const N = (description) => ({ type: 'INTEGER', description });
const F = (description) => ({ type: 'NUMBER', description });
const B = (description) => ({ type: 'BOOLEAN', description });
const fn = (name, description, properties, required = []) => ({ name, description, parameters: { type: 'OBJECT', properties, required } });
const MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const PUSH_KEYS = { goals: ['goalAlerts', 'שערים'], red_cards: ['redCardAlerts', 'כרטיסים אדומים'], match_start: ['matchStartAlerts', 'תחילת משחק'], match_end: ['matchEndAlerts', 'סיום משחק'], late_drama: ['lateDramaAlerts', 'דרמה בסוף'], exact_score: ['exactScoreAlerts', 'בול'] };

const MATCH = S('כינוי המשחק M..., או מזהה המשחק מ-query_data למשחק משבוע ישן');
const WEEK = S('כינוי השבוע W..., ולשבוע ישן: השם המדויק שלו או ה-_id מ-query_data');
const USER = S('כינוי המשתמש U...');
const LEAGUE = S('כינוי הליגה הפרטית L... (ברירת מחדל: הליגה הנוכחית)');
const HEX = S('צבע #RRGGBB');

const TOOLS = [
  // משחקים ותוצאות
  fn('add_match', 'הוספת משחק ידנית לשבוע (משחק שלא קיים ב-365)', { week: WEEK, competition: S('כינוי התחרות C...'), team1: S('בית'), team2: S('חוץ'), date: S('YYYY-MM-DD'), time: S('HH:MM') }, ['week', 'competition', 'team1', 'team2', 'date', 'time']),
  fn('edit_match', 'עריכת משחק קיים: קבוצות, מועד, תחרות, יחסים, או פתיחה/סגירה של הימור ההארכה. רק מה שביקשו לשנות', {
    match: MATCH, team1: S('שם חדש לקבוצה הראשונה'), team2: S('שם חדש לקבוצה השנייה'), date: S('YYYY-MM-DD'), time: S('HH:MM'), competition: S('כינוי התחרות C...'),
    odds_home: F('יחס לניצחון הראשונה'), odds_draw: F('יחס לתיקו'), odds_away: F('יחס לניצחון השנייה'), clear_odds: B('true = למחוק את היחסים'), extra_time_bet: S('"open" / "closed" / "auto" - הימור הארכה במשחק')
  }, ['match']),
  fn('set_match_result', 'הזנה או תיקון ידני של תוצאת משחק, עם חישוב הניקוד מיד אחר כך. תוצאות מגיעות מ-365 לבד, אז רק כשביקשו במפורש', {
    match: MATCH, home: N('שערים לקבוצה הראשונה'), away: N('שערים לקבוצה השנייה'), final_home: N('בסוף ההארכה: שערים לראשונה (רק אם הייתה הארכה)'), final_away: N('בסוף ההארכה: שערים לשנייה')
  }, ['match', 'home', 'away']),
  fn('clear_match_result', 'מחיקת התוצאה של משחק וחישוב הניקוד מחדש (המשחק וההימורים נשארים)', { match: MATCH }, ['match']),
  fn('sync_week', 'עדכון שבוע מ-365 עכשיו: תוצאות (וניקוד), יחסים או ערוצי שידור', { week: WEEK, what: S('"results" / "odds" / "tv"') }, ['week', 'what']),
  fn('recalculate_scores', 'חישוב מחדש של הניקוד של שבוע לפי התוצאות השמורות, בלי לשלוח התראות', { week: WEEK }, ['week']),
  fn('move_week', 'שינוי החודש או העונה שהשבוע שייך אליהם', { week: WEEK, month: N('חודש 1-12'), season: S('עונה, למשל 2026-27') }, ['week']),
  // משתמשים
  fn('delete_user', 'מחיקה לצמיתות של משתמש עם כל ההימורים והניקוד שלו. להוציא מליגה אחת בלבד - league_member', { user: USER }, ['user']),
  fn('reset_password', 'סיסמה חדשה למשתמש ששכח. השרת בוחר סיסמה והיא מוצגת רק בכרטיס', { user: USER, password: S('רק אם המנהל אמר סיסמה מסוימת (לפחות 6 תווים)') }, ['user']),
  fn('set_username', 'שינוי שם המשתמש להתחברות (לא שם התצוגה)', { user: USER, username: S('אנגלית/מספרים, בלי רווחים') }, ['user', 'username']),
  fn('set_user_role', 'הפיכת שחקן למנהל ראשי של כל האפליקציה, או ביטול. למנהל של ליגה אחת - league_member', { user: USER, role: S('"admin" / "player"') }, ['user', 'role']),
  fn('set_user_alerts', 'הדלקה או כיבוי של סוגי התראות למשתמש', { user: USER, ...Object.fromEntries(Object.entries(PUSH_KEYS).map(([k, v]) => [k, B(`התראות ${v[1]}`)])) }, ['user']),
  // ליגות פרטיות
  fn('league_member', 'חברות בליגה פרטית: צירוף שחקן, מינוי למנהל הליגה, ביטול מינוי, או הוצאה מהליגה', { user: USER, action: S('"add" / "make_manager" / "remove_manager" / "remove"'), league: LEAGUE }, ['user', 'action']),
  fn('edit_league', 'עריכת ליגה פרטית: שם, אימוג׳י, צבע, קישור תשלום, השהיה, או קישור הזמנה חדש', { league: LEAGUE, name: S('שם חדש'), emoji: S('אימוג׳י'), color: HEX, pay_link: S('קישור https לתשלום בביט, או "none" לביטול התשלום'), active: B('false = להשהות, true = להחזיר'), new_invite: B('true = קישור הזמנה חדש, הקודם יפסיק לעבוד') }),
  fn('create_league', 'פתיחת ליגה פרטית חדשה', { name: S('שם הליגה'), emoji: S('אימוג׳י'), color: HEX }, ['name']),
  fn('delete_league', 'מחיקת ליגה פרטית (אפשר לשחזר), שחזור, דחיית המחיקה הסופית, או מחיקה סופית', { league: S('כינוי הליגה L...'), action: S('"delete" / "restore" / "postpone" / "keep" (לא תימחק לבד) / "purge" (סופי, רק אם ביקשו "סופית")'), days: N('ל-postpone: בכמה ימים') }, ['league', 'action']),
  fn('league_creation_rules', 'מי יכול לפתוח ליגות, מגבלות, ותקופת החסד של ליגה שנמחקה', { mode: S('"off" / "selected" / "all"'), max_per_creator: N('1-10'), max_members: N('2-200'), max_leagues: N('1-100'), grace_days: N('ימים עד מחיקה סופית, 1-365'), purge_needs_approval: B('true = מחיקה סופית רק באישור') }),
  fn('allow_league_creator', 'הרשאה לשחקן מסוים לפתוח ליגות, או ביטולה', { user: USER, allow: B('true לאשר, false לבטל') }, ['user', 'allow']),
  // תשלומים
  fn('pay_reminder', 'תזכורת התשלום החודשית של הליגה: הדלקה, מועד וטקסט, או שליחה עכשיו למי שלא שילם', { enabled: B('דלוקה / כבויה'), days_before: N('ימים לפני סוף החודש: 0, 3, 5 או 7'), hour: N('שעה: 10, 13, 18, 20 או 22'), title: S('כותרת אישית'), body: S('טקסט אישי'), send_now: B('true = לשלוח עכשיו') }),
  // תחרויות
  fn('edit_competition', 'עריכת תחרות (פרמיירליג, ליגת העל...): שם, צבע, סדר, הסתרה או החזרה', { competition: S('כינוי C..., או השם המדויק של תחרות מוסתרת'), name: S('שם חדש'), color: HEX, order: N('מקום ברשימה'), active: B('false = להסתיר, true = להחזיר') }, ['competition']),
  fn('add_competition', 'הוספת תחרות חדשה מ-365 לאפליקציה', { name: S('השם בעברית שיוצג'), key: S('מפתח באנגלית קטנה, למשל portuguese'), search: S('שם התחרות כמו שהוא ב-365 (עברית), לאיתור'), color: HEX }, ['name', 'key', 'search']),
  fn('delete_competition', 'מחיקת תחרות (רק אם אין בה משחקים; אחרת להסתיר)', { competition: S('כינוי C...') }, ['competition']),
  // תקלות
  fn('resolve_error', 'סימון תקלה של משתמש (query_data errors) כטופלה, או פתיחה מחדש', { ids: { type: 'ARRAY', items: S('_id של תקלה'), description: 'המזהים כפי שחזרו' }, resolved: B('ברירת מחדל true') }, ['ids'])
];
const NAMES = new Set(TOOLS.map((t) => t.name));

const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const bool = (v) => typeof v === 'boolean';
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ''));
const color = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : null);
const dayMonth = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '')); return m && Number.isFinite(Date.parse(v)) ? `${m[3]}.${m[2]}` : null; };
const clock = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? v : null);
const need = (ok, why) => { if (!ok) throw new Error(why); return ok; };
const note = (title, detail = '') => ({ type: 'note', title, detail, steps: [] });

// מה שצריך לבדוק במסד לפני שמציעים (בבדיקות - מוחלף)
const LOOKUP = {
  memberRole: async (leagueId, userId) => (await require('../models/Membership').findOne({ privateLeagueId: leagueId, userId, active: true }, 'role').lean())?.role || null,
  errors: async (ids) => require('../models/ClientError').find({ _id: { $in: ids } }, 'message screen userCount').lean(),
  competition365: async (id) => require('../models/League').findOne({ scores365CompetitionId: id }, 'name active').lean()
};

// ctx: { snap, week, matchOf, me, describeWeek, find365, lookup }. u - המשתמש, אחרי שנבדק שאין כפל שמות
async function build(name, args, { snap, week, matchOf, me, describeWeek, find365, lookup = LOOKUP, u }) {
  const card = (title, lines, steps, extra = {}) => ({ type: name, title, detail: [].concat(lines).filter(Boolean).join('\n'), steps, ...extra });
  const who = u && `${u.name} (@${u.username})`;
  const wk = () => { const w = week(args.week); need(w && !w.isNew, 'bad week'); return w; };
  const mt = () => { const m = need(matchOf(args.match), 'bad match'); const w = Object.values(snap.refs.W || {}).find((x) => String(x._id) === String(m.weekId)); return { m, vs: `${m.team1} - ${m.team2}`, where: [w && `"${w.name}" · ${MONTHS[w.month] || ''}`, m.date, m.time].filter(Boolean).join(' · ') }; };
  const lg = (must) => { const own = { _id: snap.leagueId, name: snap.leagueName, isMain: snap.isMain }; const l = args.league ? snap.refs.L?.[args.league] : must ? null : own; return need(l, 'bad league'); };
  const calc = (weekId, body = {}) => ({ method: 'POST', path: `/scores/calculate/${weekId}`, body });

  switch (name) {
    case 'add_match': {
      const w = wk(), c = need(snap.refs.C?.[args.competition], 'bad competition');
      const t1 = clean(args.team1, 40), t2 = clean(args.team2, 40), date = need(dayMonth(args.date), 'bad date'), time = need(clock(args.time), 'bad time');
      need(t1 && t2 && t1 !== t2, 'bad teams');
      return card(`הוספת ${t1} - ${t2} ל"${w.name}"`, [`${c.name} · ${date}.${args.date.slice(0, 4)} ${time}`, 'משחק שלא יימצא ב-365 לא יקבל תוצאה לבד'], [{ method: 'POST', path: '/matches', body: { weekId: w.id, leagueId: String(c._id), team1: t1, team2: t2, date, time, year: Number(args.date.slice(0, 4)) } }]);
    }
    case 'edit_match': {
      const { m, vs, where } = mt(), body = {}, lines = [where];
      for (const k of ['team1', 'team2']) if (args[k] !== undefined) { body[k] = need(clean(args[k], 40), 'bad team'); lines.push(`${m[k]} ← ${body[k]}`); }
      if (args.date !== undefined) { body.date = need(dayMonth(args.date), 'bad date'); body.year = Number(args.date.slice(0, 4)); lines.push(`תאריך: ${m.date} ← ${body.date}.${body.year}`); }
      if (args.time !== undefined) { body.time = need(clock(args.time), 'bad time'); lines.push(`שעה: ${m.time} ← ${body.time}`); }
      if (args.competition !== undefined) { const c = need(snap.refs.C?.[args.competition], 'bad competition'); body.leagueId = String(c._id); lines.push(`תחרות: ${c.name}`); }
      const odds = { homeWin: args.odds_home, draw: args.odds_draw, awayWin: args.odds_away };
      if (args.clear_odds === true) { body.odds = null; lines.push('היחסים יימחקו'); } else if (Object.values(odds).some((v) => v !== undefined)) {
        const next = { ...(m.odds ? { homeWin: m.odds.homeWin, draw: m.odds.draw, awayWin: m.odds.awayWin } : {}), ...Object.fromEntries(Object.entries(odds).filter(([, v]) => v !== undefined)) };
        need(['homeWin', 'draw', 'awayWin'].every((k) => Number(next[k]) >= 1), 'bad odds'); // יחס חסר היה נמחק בשקט
        body.odds = next; lines.push(`יחסים: ${next.homeWin} / ${next.draw} / ${next.awayWin}`);
      }
      if (args.extra_time_bet !== undefined) { const v = { open: true, closed: false, auto: 'auto' }[args.extra_time_bet]; need(v !== undefined, 'bad extra time'); body.etOverride = v; lines.push(`הימור הארכה: ${v === true ? 'פתוח' : v === false ? 'סגור' : 'אוטומטי'}`); }
      need(Object.keys(body).length, 'nothing to change');
      return card(`עריכת ${vs}`, lines, [{ method: 'PATCH', path: `/matches/${m._id}`, body }]);
    }
    case 'set_match_result': {
      const { m, vs, where } = mt();
      need(isInt(args.home, 0, 20) && isInt(args.away, 0, 20), 'bad score');
      if (m.fullDate && new Date(m.fullDate) > new Date()) return note(`${vs} עוד לא התחיל`, `${where}\nתוצאה מזינים רק אחרי שהמשחק התחיל`);
      const r = m.result, had = r && r.team1Goals != null, body = { team1Goals: args.home, team2Goals: args.away };
      if (args.final_home !== undefined || args.final_away !== undefined) { need(isInt(args.final_home, args.home, 30) && isInt(args.final_away, args.away, 30), 'bad final'); body.finalScore = { team1Goals: args.final_home, team2Goals: args.final_away }; }
      return card(`תוצאה: ${m.team1} ${args.home}-${args.away} ${m.team2}`, [where, body.finalScore && `אחרי הארכה: ${args.final_home}-${args.final_away}`, had ? `עכשיו: ${r.team1Goals}-${r.team2Goals}. הניקוד יחושב מחדש, בלי התראות` : 'הניקוד יחושב, ויישלחו התראות סיום ובול כרגיל', 'תוצאה ידנית לא מתעדכנת יותר מ-365'],
        [{ method: 'PATCH', path: `/matches/${m._id}/result`, body }, calc(m.weekId, had ? {} : { matchId: String(m._id) })], had ? { danger: true, button: 'לתקן את התוצאה', undo: true } : {});
    }
    case 'clear_match_result': {
      const { m, vs, where } = mt();
      if (!m.result || m.result.team1Goals == null) return note(`ל${vs} אין תוצאה למחוק`, where);
      return card(`מחיקת התוצאה של ${vs}`, [where, `עכשיו: ${m.result.team1Goals}-${m.result.team2Goals}. הנקודות על המשחק יירדו`, m.externalId && 'אם המשחק הסתיים, התוצאה מ-365 תיכנס שוב לבד בתוך שעה'], [{ method: 'DELETE', path: `/matches/${m._id}/result` }, calc(m.weekId)], { danger: true });
    }
    case 'sync_week': {
      const w = wk(), what = { results: 'תוצאות וניקוד', odds: 'יחסים', tv: 'ערוצי שידור' }[need(args.what, 'bad what')];
      need(what, 'bad what');
      return card(`עדכון ${what} מ-365: "${w.name}"`, describeWeek(snap, w), [{ method: 'POST', path: `/external/sync-${args.what}/${w.id}`, body: {}, ...(args.what === 'results' ? { carry: 'updatedMatchIds' } : {}) }, ...(args.what === 'results' ? [calc(w.id, { matchIds: '{{updatedMatchIds}}' })] : [])]);
    }
    case 'recalculate_scores': { const w = wk(); return card(`חישוב ניקוד מחדש: "${w.name}"`, [describeWeek(snap, w), 'לפי התוצאות השמורות, בלי התראות'], [calc(w.id)]); }
    case 'move_week': {
      const w = wk(), month = args.month === undefined ? w.doc.month : args.month, season = args.season === undefined ? w.doc.season : clean(args.season, 7);
      need(isInt(month, 1, 12) && /^\d{4}-\d{2}$/.test(season), 'bad month'); need(month !== w.doc.month || season !== w.doc.season, 'nothing to change');
      return card(`העברת "${w.name}" ל${MONTHS[month]} ${season}`, [`עכשיו: ${MONTHS[w.doc.month] || ''} ${w.doc.season || ''}`, 'הנקודות שלו ייספרו בטבלה של החודש החדש'], [{ method: 'PATCH', path: `/weeks/${w.id}`, body: { name: w.name, month, season } }]);
    }

    case 'delete_user':
      if (u.role === 'admin' || String(u._id) === me) return note('אי אפשר למחוק מנהל מכאן', who);
      return card(`מחיקת המשתמש ${u.name}`, [who, 'יימחקו גם כל ההימורים והניקוד שלו, בכל הליגות. אין שחזור'], [{ method: 'DELETE', path: `/auth/users/${u._id}` }], { danger: true });
    case 'reset_password': {
      if (String(u._id) === me) return note('את הסיסמה שלך מחליפים בהגדרות החשבון', 'רובוגול לא נוגע בחשבון שממנו מחוברים');
      const { tooShort, randomPassword } = require('./passwordRules');
      const asked = clean(args.password, 30), pw = tooShort(asked) ? randomPassword() : asked;
      return card(`סיסמה חדשה ל${u.name}`, [`שם משתמש: ${u.username}`, `סיסמה: ${pw}`, asked && pw !== asked && 'הסיסמה שביקשת קצרה מ-6 תווים, אז נבחרה אחרת', 'המכשירים המחוברים ינותקו'], [{ method: 'PATCH', path: `/auth/users/${u._id}/password`, body: { newPassword: pw } }]);
    }
    case 'set_username': {
      const un = String(args.username || '').trim().toLowerCase().replace(/\s+/g, '');
      need(/^[a-z0-9._-]{2,30}$/.test(un) && un !== u.username, 'bad username');
      if (Object.values(snap.refs.U || {}).some((x) => String(x.username).toLowerCase() === un)) return note(`שם המשתמש @${un} כבר תפוס`);
      return card(`שם משתמש ל${u.name}: @${un}`, [`עכשיו: @${u.username}`, 'מעכשיו מתחברים עם השם החדש'], [{ method: 'PATCH', path: `/auth/users/${u._id}`, body: { username: un } }]);
    }
    case 'set_user_role': {
      need(['admin', 'player'].includes(args.role) && u.role !== args.role, 'bad role');
      if (String(u._id) === me) return note('אי אפשר לבטל את עצמך כמנהל');
      return card(args.role === 'admin' ? `מינוי ${u.name} למנהל ראשי` : `ביטול הניהול הראשי של ${u.name}`, [who, args.role === 'admin' ? 'תהיה לו גישה לכל האפליקציה: משתמשים, תוצאות, מחיקות' : 'יחזור להיות שחקן רגיל'], [{ method: 'PATCH', path: `/auth/users/${u._id}`, body: { role: args.role } }], { danger: true, button: args.role === 'admin' ? 'למנות' : 'לבטל את הניהול', undo: true });
    }
    case 'set_user_alerts': {
      const on = Object.entries(PUSH_KEYS).filter(([k]) => bool(args[k])); need(on.length, 'nothing to change');
      return card(`התראות של ${u.name}`, [who, ...on.map(([k, v]) => `${v[1]}: ${args[k] ? 'דלוק' : 'כבוי'}`)], [{ method: 'PATCH', path: '/notifications/settings', body: { userId: String(u._id), ...Object.fromEntries(on.map(([k, v]) => [v[0], args[k]])) } }]);
    }

    case 'league_member': {
      const l = lg(), path = `/private-leagues/${l._id}/members/${u._id}`;
      if (u.role === 'admin') return note('מנהל ראשי לא נספר כחבר בליגה', who);
      const role = await lookup.memberRole(l._id, u._id); // null = לא חבר
      if (args.action === 'remove') return !role ? note(`${u.name} לא בליגה "${l.name}"`) : card(`הוצאת ${u.name} מ"${l.name}"`, [who, role === 'manager' && '⚠️ בתפקיד מנהל בליגה הזו', 'ההימורים והניקוד נשמרים, ואפשר לצרף שוב'], [{ method: 'DELETE', path }], { danger: true, button: 'להוציא', undo: true });
      const t = { add: `צירוף ${u.name} ל"${l.name}"`, make_manager: `מינוי ${u.name} למנהל "${l.name}"`, remove_manager: `ביטול הניהול של ${u.name} ב"${l.name}"` }[args.action];
      need(t, 'bad action');
      // אותו נתיב מצרף וקובע תפקיד: בלי הבדיקות "צירוף" של מנהל היה מוריד אותו לשחקן, ו"ביטול מינוי" היה מצרף זר
      if (args.action === 'add' && role) return note(`${u.name} כבר בליגה "${l.name}"`, role === 'manager' ? 'בתפקיד מנהל' : '');
      if (args.action === 'make_manager' && role === 'manager') return note(`${u.name} כבר מנהל את "${l.name}"`);
      if (args.action === 'remove_manager' && role !== 'manager') return note(`${u.name} לא מנהל את "${l.name}"`);
      return card(t, [who, args.action === 'remove_manager' && 'נשאר בליגה כשחקן', args.action === 'make_manager' && !role && 'עוד לא בליגה - גם יצטרף אליה'], [{ method: 'PUT', path, body: { role: args.action === 'make_manager' ? 'manager' : 'player' } }]);
    }
    case 'edit_league': {
      const l = lg(), body = {}, lines = [];
      if (args.name !== undefined) { body.name = need(clean(args.name, 30), 'bad name'); need(body.name.length >= 2, 'bad name'); lines.push(`שם: ${l.name} ← ${body.name}`); }
      if (args.emoji !== undefined) { body.emoji = need(clean(args.emoji, 8), 'bad emoji'); lines.push(`אימוג׳י: ${body.emoji}`); }
      if (args.color !== undefined) { body.color = need(color(args.color), 'bad color'); lines.push(`צבע: ${body.color}`); }
      if (args.pay_link !== undefined) { const off = /^none$/i.test(args.pay_link), link = off ? '' : require('./payments').cleanPayLink(args.pay_link); need(off || link, 'bad link'); body.payLink = link; lines.push(off ? 'התשלום בליגה יבוטל' : `קישור תשלום: ${link}`); }
      if (bool(args.active)) { need(args.active || !l.isMain, 'main'); body.active = args.active; lines.push(args.active ? 'הליגה חוזרת לפעול' : 'הליגה מושהית: לא תיפתח לשחקנים'); }
      const steps = Object.keys(body).length ? [{ method: 'PATCH', path: `/private-leagues/${l._id}`, body }] : [];
      if (args.new_invite === true) { steps.push({ method: 'POST', path: `/private-leagues/${l._id}/invite`, body: {} }); lines.push('קישור הזמנה חדש: הקודם יפסיק לעבוד, וההצטרפות בקישור תיפתח'); }
      need(steps.length, 'nothing to change');
      return card(`עריכת הליגה "${l.name}"`, lines, steps, args.active === false ? { danger: true, button: 'להשהות', undo: true } : body.payLink !== undefined ? { danger: true, button: 'לשנות', undo: true } : {}); // קישור תשלום: לשם הולך הכסף
    }
    case 'create_league': {
      const nm = clean(args.name, 30); need(nm.length >= 2, 'bad name');
      return card(`ליגה חדשה: "${nm}"`, 'אחרי הפתיחה אפשר לבקש ממני למנות לה מנהל', [{ method: 'POST', path: '/private-leagues', body: { name: nm, ...(args.emoji ? { emoji: clean(args.emoji, 8) } : {}), ...(color(args.color) ? { color: args.color } : {}) } }]);
    }
    case 'delete_league': {
      const l = lg(true), base = `/private-leagues/${l._id}`;
      if (l.isMain) return note('את הליגה הראשית אי אפשר למחוק');
      if (args.action === 'delete') return l.deletedAt ? note(`"${l.name}" כבר מחוקה`) : card(`מחיקת הליגה "${l.name}"`, 'תיעלם לכל החברים. אפשר לשחזר עד המחיקה הסופית', [{ method: 'DELETE', path: base, body: { confirmName: l.name } }], { danger: true, undo: true });
      if (!l.deletedAt) return note(`"${l.name}" לא מחוקה`, args.action === 'purge' ? 'קודם מוחקים אותה מחיקה רגילה' : '');
      if (args.action === 'restore') return card(`שחזור הליגה "${l.name}"`, 'תחזור לכל החברים', [{ method: 'POST', path: `${base}/restore`, body: {} }]);
      if (args.action === 'postpone') { const days = isInt(args.days, 1, 365) ? args.days : 30; return card(`דחיית המחיקה הסופית של "${l.name}"`, `בעוד ${days} ימים`, [{ method: 'PATCH', path: `${base}/purge`, body: { days } }]); }
      if (args.action === 'keep') return card(`"${l.name}" לא תימחק לבד`, 'מחיקה סופית רק ביוזמתך', [{ method: 'PATCH', path: `${base}/purge`, body: { never: true } }]);
      need(args.action === 'purge', 'bad action');
      return card(`מחיקה סופית של "${l.name}"`, 'כל השבועות, ההימורים והניקוד שלה יימחקו. אין שחזור', [{ method: 'DELETE', path: `${base}/purge`, body: { confirmName: l.name } }], { danger: true });
    }
    case 'league_creation_rules': {
      const c = {}, d = {}, lines = [];
      if (args.mode !== undefined) { const t = { off: 'אף אחד', selected: 'רק מי שאושר', all: 'כולם' }[args.mode]; need(t, 'bad mode'); c.mode = args.mode; lines.push(`מי פותח ליגות: ${t}`); }
      for (const [k, key, lo, hi, t] of [['max_per_creator', 'maxPerCreator', 1, 10, 'ליגות לשחקן'], ['max_members', 'maxMembers', 2, 200, 'חברים בליגה'], ['max_leagues', 'maxLeagues', 1, 100, 'ליגות בסך הכל']]) if (args[k] !== undefined) { need(isInt(args[k], lo, hi), 'bad limit'); c[key] = args[k]; lines.push(`עד ${args[k]} ${t}`); }
      if (args.grace_days !== undefined) { need(isInt(args.grace_days, 1, 365), 'bad days'); d.graceDays = args.grace_days; lines.push(`מחיקה סופית אחרי ${args.grace_days} ימים`); }
      if (bool(args.purge_needs_approval)) { d.requireApproval = args.purge_needs_approval; lines.push(args.purge_needs_approval ? 'מחיקה סופית רק באישור' : 'מחיקה סופית אוטומטית'); }
      need(lines.length, 'nothing to change');
      return card('כללי פתיחה ומחיקה של ליגות', lines, [...(Object.keys(c).length ? [{ method: 'PATCH', path: '/private-leagues/settings/creation', body: c }] : []), ...(Object.keys(d).length ? [{ method: 'PATCH', path: '/private-leagues/settings/deletion', body: d }] : [])]);
    }
    case 'allow_league_creator': need(bool(args.allow), 'bad allow'); return card(args.allow ? `הרשאה ל${u.name} לפתוח ליגות` : `ביטול ההרשאה של ${u.name} לפתוח ליגות`, who, [{ method: 'PATCH', path: `/private-leagues/creators/${u._id}`, body: { allow: args.allow } }]);

    case 'pay_reminder': {
      const R = require('./payReminder'), body = {}, lines = [`ליגה "${snap.leagueName}"`];
      if (bool(args.enabled)) { body.enabled = args.enabled; lines.push(args.enabled ? 'דלוקה' : 'כבויה'); }
      if (args.days_before !== undefined) { need(R.DAYS.includes(args.days_before), 'bad days'); body.daysBefore = args.days_before; lines.push(args.days_before ? `${args.days_before} ימים לפני סוף החודש` : 'ביום האחרון של החודש'); }
      if (args.hour !== undefined) { need(R.HOURS.includes(args.hour), 'bad hour'); body.hour = args.hour; lines.push(`בשעה ${args.hour}:00`); }
      if (args.title !== undefined || args.body !== undefined) { const t = clean(args.title, 60), b = clean(args.body, 160); need(t && b, 'title and body'); Object.assign(body, { text: 'custom', customTitle: t, customBody: b }); lines.push(`"${t}" - ${b}`); }
      const p = `/payments/league/${snap.leagueId}/reminder`, steps = Object.keys(body).length ? [{ method: 'PUT', path: p, body }] : [];
      if (args.send_now === true) { steps.push({ method: 'POST', path: `${p}/send`, body: {} }); lines.push('נשלחת עכשיו למי שלא סימן ששילם'); }
      need(steps.length, 'nothing to change');
      return card(args.send_now === true ? 'שליחת תזכורת תשלום עכשיו' : 'תזכורת התשלום החודשית', lines, steps);
    }

    case 'edit_competition': {
      const c = need(snap.refs.C?.[args.competition], 'bad competition'), body = {}, lines = [];
      if (args.name !== undefined) { body.name = clean(args.name, 40); need(body.name.length >= 2, 'bad name'); lines.push(`שם: ${c.name} ← ${body.name}`); }
      if (args.color !== undefined) { body.color = need(color(args.color), 'bad color'); lines.push(`צבע: ${body.color}`); }
      if (args.order !== undefined) { need(isInt(args.order, 0, 999), 'bad order'); body.order = args.order; lines.push(`מקום ברשימה: ${args.order}`); }
      if (bool(args.active)) { body.active = args.active; lines.push(args.active ? 'חוזרת לרשימה' : 'מוסתרת מהרשימה. משחקים קיימים נשארים'); }
      need(lines.length, 'nothing to change');
      return card(`עריכת התחרות ${c.name}`, lines, [{ method: 'PATCH', path: `/leagues/${c._id}`, body }]);
    }
    case 'add_competition': {
      const nm = clean(args.name, 40), key = String(args.key || '').trim().toLowerCase(); need(nm.length >= 2 && /^[a-z0-9_-]{2,30}$/.test(key), 'bad competition');
      const found = await find365(clean(args.search, 60));
      if (found.length !== 1) return note(found.length ? `יש כמה תחרויות מתאימות ב-365 ל"${clean(args.search, 60)}"` : `לא מצאתי ב-365 תחרות בשם "${clean(args.search, 60)}"`, found.slice(0, 8).map((x) => `• ${x.name}`).join('\n'));
      const taken = await lookup.competition365(found[0].id); if (taken) return note(`התחרות כבר קיימת: ${taken.name}`, taken.active === false ? 'היא מוסתרת. אפשר לבקש ממני להחזיר אותה' : '');
      return card(`תחרות חדשה: ${nm}`, `ב-365: ${found[0].name}`, [{ method: 'POST', path: '/leagues', body: { name: nm, key, ...(color(args.color) ? { color: args.color } : {}), scores365CompetitionId: found[0].id, scores365Name: found[0].name } }]);
    }
    case 'delete_competition': { const c = need(snap.refs.C?.[args.competition], 'bad competition'); return card(`מחיקת התחרות ${c.name}`, 'אפשר רק אם אין בה אף משחק. אחרת כדאי להסתיר אותה', [{ method: 'DELETE', path: `/leagues/${c._id}` }], { danger: true }); }

    case 'resolve_error': {
      const ids = [...new Set((Array.isArray(args.ids) ? args.ids : []).filter(isId))].slice(0, 50); need(ids.length, 'bad ids');
      const done = args.resolved !== false;
      const rows = await lookup.errors(ids); need(rows.length === ids.length, 'unknown error');
      return card(`${ids.length === 1 ? 'תקלה אחת' : `${ids.length} תקלות`}: ${done ? 'סימון כטופל' : 'פתיחה מחדש'}`, rows.slice(0, 8).map((e) => `• ${clean(e.message, 90) || 'בלי הודעה'}${e.screen ? ` (${clean(e.screen, 30)})` : ''}`).concat(rows.length > 8 ? [`ועוד ${rows.length - 8}`] : []), ids.map((id) => ({ method: 'POST', path: `/logs/client-errors/${id}/resolve`, body: { resolved: done } })));
    }
    default: throw new Error('unknown tool');
  }
}

// שבוע ישן לפי שם, משחק לפי מזהה, תחרות מוסתרת לפי שם - רק מהליגה הנוכחית.
// נוספים לכינויים של הבקשה הזו, והכרטיס מראה בדיוק במה מדובר
// כמה שבועות באותו שם ("סופ"ש 1" יש בכל חודש) - שואלים, לא בוחרים
async function resolveRefs(calls, snap, questions = [], said = '') {
  const addWeek = async (key, w) => {
    snap.refs.W[key] = w;
    const [matches, bets] = await Promise.all([Match.find({ weekId: w._id }, 'team1 team2').sort({ fullDate: 1 }).lean(), require('../models/Bet').distinct('userId', { weekId: w._id })]);
    snap.info = snap.info || {};
    snap.info[String(w._id)] = { status: `${MONTHS[w.month] || ''} ${w.season || ''} · ${w.scoresCalculatedAt ? 'ניקוד חושב' : w.active ? 'פעיל' : 'טיוטה'}`, created: '', matches: matches.length, sample: matches.slice(0, 3).map((m) => `${m.team1}-${m.team2}`), bets: bets.length, sameName: 1 };
  };
  const [Week, Match, League] = ['Week', 'Match', 'League'].map((m) => require(`../models/${m}`));
  for (const { args = {} } of calls) {
    const w = args.week;
    if (typeof w === 'string' && w !== 'new' && !snap.refs.W[w]) {
      const found = await Week.find({ privateLeagueId: snap.leagueId, ...(isId(w) ? { _id: w } : { name: w.trim() }) }).sort({ createdAt: -1 }).limit(12).lean();
      // "סופ"ש 1 של נובמבר", או התשובה לשאלה מלמטה
      const named = found.length > 1 ? found.filter((x) => MONTHS[x.month] && String(said || '').includes(MONTHS[x.month])) : found;
      if (named.length === 1) found.splice(0, found.length, named[0]);
      if (found.length === 1) await addWeek(w, found[0]);
      else if (found.length) { const q = `יש ${found.length} שבועות בשם "${w.trim()}": ${found.map((x) => `${MONTHS[x.month] || ''} ${x.season || ''}`).join(', ')}. לאיזה התכוונת?`; if (!questions.includes(q)) questions.push(q); }
    }
    if (isId(args.match) && !snap.refs.M[args.match]) {
      const m = await Match.findById(args.match).lean();
      const wk = m && await Week.findOne({ _id: m.weekId, privateLeagueId: snap.leagueId }).lean();
      if (wk) { snap.refs.M[args.match] = m; if (!Object.values(snap.refs.W).some((x) => String(x._id) === String(wk._id))) await addWeek(String(wk._id), wk); }
    }
    const c = args.competition;
    if (typeof c === 'string' && c && !snap.refs.C[c]) { const found = await League.find({ name: c.trim() }).limit(2).lean(); if (found.length === 1) [snap.refs.C[c]] = found; }
  }
}

module.exports = { TOOLS, NAMES, LOOKUP, build, resolveRefs };
