// רובוגול קורא נתונים (routes/agent.js): כלי קריאה בלבד למנהל הראשי, כדי
// לענות על כל שאלה על האפליקציה - ניקוד, הימורים, שחקנים, יומנים, לוגים.
//
// בטיחות:
// - רק אוספים מהרשימה למטה, רק find / count / aggregate. בלי כתיבה, ובלי
//   שלבים שכותבים או מריצים קוד ($out, $merge, $where, $function...).
// - שדות רגישים (סיסמאות, מכשירי פוש, טוקנים, מיילים) נמחקים מכל תוצאה,
//   גם אם המודל ביקש אותם במפורש או הגיע אליהם דרך $lookup.
// - התוצאה מוגבלת בגודל, כדי שלא תמלא את ההקשר של המודל.

const mongoose = require('mongoose');

// notes = מה שאי אפשר לדעת משם השדה: פורמט, משמעות, ומה פירוש רשומה חסרה.
// אוסף חדש חייב להופיע כאן או ב-HIDDEN - agentData.test.js נכשל אחרת
const COLLECTIONS = {
  users: { model: 'User', about: 'משתמשים', notes: 'role: player / admin (המנהל הראשי) / bot (McCannkey). מנהל ליגה הוא לא role כאן אלא memberships.role=manager. defaultTab = המסך שנפתח בכניסה. pushSettings.enabled לבד לא מספיק: בלי מכשירים רשומים התראות לא מגיעות - למצב ההתראות עדיף app_screen push_overview. pushSettings.lostAt = המכשיר האחרון התנתק. linkedAccounts = כמה חשבונות של אותו אדם' },
  weeks: { model: 'Week', about: 'שבועות (מחזורי) הימורים', notes: 'month = מספר 1-12, season = "2026-27". שמות חוזרים בין חודשים (סופ"ש 3) - לזהות לפי שם + חודש + עונה. active = נפתח להימורים, false = טיוטה או כבוי. lockMode match = כל משחק ננעל בשעתו, week או חסר = הכל ב-lockTime. scoresCalculatedAt = הניקוד חושב' },
  matches: { model: 'Match', about: 'משחקים בשבוע', notes: 'date = "DD.MM", time = "HH:MM" (ישראל), fullDate = התאריך המלא - לסינון ומיון רק לפיו. result חסר = עוד לא נגמר. result = 90 דקות; result.finalScore = אחרי הארכה, אם הייתה. odds.homeWin = יחס לניצחון team1, awayWin = team2. et = האם תיקו מוביל להארכה (override של המנהל גובר על auto). resultSource: manual או auto:... . אותו משחק אמיתי מופיע פעם לכל ליגה פרטית' },
  bets: { model: 'Bet', about: 'הימורים', notes: 'prediction = הניחוש, points = הנקודות (0 גם לפני שהמשחק נגמר - לבדוק result). extraTime = ניחוש לסוף ההארכה. reactions = תגובות אימוג׳י. אין הימור = אין רשומה. אין כאן ליגה - דרך weekId' },
  scores: { model: 'Score', about: 'ניקוד שבועי לשחקן', notes: 'weeklyScore = השבוע. לסכום חודשי או כללי לסכם weeklyScore, לא לסמוך על monthlyScore / totalScore השמורים' },
  boosts: { model: 'Boost', about: 'משחק הבוסט שבחר שחקן בשבוע', notes: 'אין רשומה = לא בחר. הכלל דלוק רק אם leagues.rules.boost.enabled' },
  leagues: { model: 'PrivateLeague', about: 'ליגות פרטיות (חבורות) והגדרות שלהן', notes: 'isMain = הליגה הראשית. deletedAt מלא = נמחקה. scoringMode 90 / full. payLink ריק = אין תשלום בליגה. payReminder = תזכורת התשלום' },
  memberships: { model: 'Membership', about: 'מי חבר באיזו ליגה פרטית', notes: 'active=false = הוצא מהליגה. role manager = מנהל ליגה (זוטר)' },
  exclusions: { model: 'MonthExclusion', about: 'שחקנים שלא משתתפים בחודש (הוחרגו מהטבלה החודשית)', notes: 'month = מספר 1-12, season = "2026-27". אין רשומה = משתתף. לשאלה מי משתתף - month_status' },
  competitions: { model: 'League', about: 'תחרויות כדורגל (פרמייר ליג, ליגת העל...)', notes: 'לא להתבלבל עם leagues' },
  activity: { model: 'ActivityLog', about: 'יומן פעילות שחקנים, 90 הימים האחרונים בלבד', notes: 'action: app_open, login, login_failed, register, bet_new, bet_change, bet_blocked, bets_import, boost, extra_time, reaction_add, reaction_remove, story_view, wrapped_view, push_on, push_off, push_settings, theme_change, profile_change, password_change, account_link, league_join. details = תיאור בעברית' },
  audit: { model: 'AuditLog', about: 'יומן פעולות מנהלים', notes: 'action בעברית, למשל: הפעלת שבוע, כיבוי שבוע, עדכון תוצאה, חישוב ניקוד, יצירת משתמש, איפוס סיסמה, אישור תשלום, ביטול תשלום, תזכורת תשלום, עריכת ליגה, מינוי מנהל ליגה' },
  pushes: { model: 'SentPush', about: 'הודעות שמנהל שלח, 90 הימים האחרונים', notes: 'kind: broadcast (לכולם), selective (לנבחרים), nudge (מי שלא הימר), week (פתיחת שבוע), pay (תשלום). reached = למי נשלח, delivered = המכשיר אישר (רק כש-receipts=true), clicks = מי לחץ. privateLeagueId=null = לכל הליגות. התראות אוטומטיות (שערים, תזכורות נעילה) לא נשמרות כאן' },
  inapp: { model: 'InAppNotification', about: 'ההודעות שמוצגות בתוך האפליקציה', notes: 'recipients ריק או חסר = לכולם' },
  payments: { model: 'Payment', about: 'תשלומים חודשיים בליגות', notes: 'month = טקסט "YYYY-MM" (לא מספר). status: paid = המנהל אישר, pending = השחקן סימן ששילם ומחכה לאישור. אין רשומה = לא שולם. לשאלה מי שילם - month_status' },
  story_views: { model: 'StoryView', about: 'כמה כל שחקן ראה מסיפור השבוע ומהסיכום', notes: 'kind story: ref = מזהה השבוע. kind wrapped: ref = "2026-27:12" או "2026-27:season". maxSeen מתוך total. אין רשומה = לא פתח' },
  errors: { model: 'ClientError', about: 'תקלות אצל משתמשים, 60 יום', notes: 'kind: crash, error, api, push. count = כמה פעמים. resolvedAt=null = פתוחה' },
  settings: { model: 'AppSetting', about: 'הגדרות מערכת ששונו', notes: 'key: leagueCreation, leagueDeletion. אין רשומה = ברירת המחדל (app_screen leagues_creation_settings)' },
  week_names: { model: 'WeekNameFeedback', about: 'אילו שמות הוצעו לשבוע ומה נבחר', notes: 'pickedIndex -1 = שם שהמנהל כתב' },
  agent_chats: { model: 'AgentChat', about: 'שיחות עם רובוגול' }
};
// אוספים שלא נקראים, ולמה
const HIDDEN = { LeagueImage: 'קובץ תמונה בינארי', WeekNameCache: 'מטמון פנימי', GoalReplay: 'נתוני בעיטות לשידור חוזר' };

const SENSITIVE = /^(password|passwordPlain|tokenVersion|subscription|subscriptions|endpoint|keys|p256dh|auth|email|inviteCode|token|tokens|refreshToken)$/i;
const FORBIDDEN = new Set(['$where', '$function', '$accumulator', '$out', '$merge', '$graphLookup', '$unionWith', '$currentOp', '$listSessions', '$collStats', '$indexStats', '$planCacheStats', '$objectToArray', '$getField']);
// הפניה לשדה רגיש בתוך aggregate ("$passwordPlain") הייתה מוציאה אותו בשם אחר
const sensitivePath = (p) => String(p).split('.').some((x) => /^(password|passwordPlain|tokenVersion|endpoint|goneEndpoints|p256dh|auth|email|inviteCode|token|tokens|refreshToken)$/i.test(x));

const modelOf = (name) => {
  const c = COLLECTIONS[name];
  if (!c) return null;
  try { return mongoose.model(c.model); } catch (e) { return require(`../models/${c.model}`); }
};

// השדות של כל אוסף, עם הסוג והערכים האפשריים - לתיאור במערכת של המודל
const INTERNAL = /^(liveSnapshot|liveLog|notifiedEvents|kitColors|matchRemindersSent|managerAlertsSent|managerNudgesSent|lockRemindersSent|pushSettings\.(subscription|goneEndpoints)|stack|fingerprint)/;
const TYPE = { String: 'טקסט', Number: 'מספר', Boolean: 'כן/לא', Date: 'תאריך', Array: 'רשימה', DocumentArray: 'רשימה', Mixed: 'חופשי' };
const fieldsOf = (name) => {
  const M = modelOf(name);
  if (!M) return [];
  return Object.keys(M.schema.paths)
    .filter((p) => p !== '__v' && !INTERNAL.test(p) && !p.split('.').some((x) => SENSITIVE.test(x)))
    .map((p) => {
      const t = M.schema.paths[p];
      const ref = t.options?.ref || t.embeddedSchemaType?.options?.ref;
      if (ref) return `${p}→${Object.keys(COLLECTIONS).find((k) => COLLECTIONS[k].model === ref) || ref}`;
      if (p === '_id') return p;
      const values = (t.enumValues || []).filter((v) => v != null);
      if (values.length) return `${p}(${values.join('|')})`;
      if (t.instance === 'Embedded') return `${p}(${Object.keys(t.schema.paths).filter((k) => k !== '_id').join('/')})`;
      const sub = t.instance === 'DocumentArray' || t.$isMongooseDocumentArray ? Object.keys(t.schema.paths).filter((k) => k !== '_id' && !SENSITIVE.test(k)) : [];
      return `${p}(${sub.length ? `רשימה של ${sub.join('/')}` : TYPE[t.instance] || t.instance})`;
    });
};
const schemaText = () => Object.keys(COLLECTIONS)
  .map((k) => `- ${k}: ${COLLECTIONS[k].about}. ${COLLECTIONS[k].notes ? `${COLLECTIONS[k].notes}. ` : ''}שדות: ${fieldsOf(k).join(', ')}`)
  .join('\n');

// JSON מהמודל -> אובייקט. מחרוזת של 24 תווים הקסה -> ObjectId, {"$date": ...} -> Date
const revive = (v) => {
  if (Array.isArray(v)) return v.map(revive);
  if (v && typeof v === 'object') {
    if (typeof v.$date === 'string' || typeof v.$date === 'number') return new Date(v.$date);
    if (typeof v.$oid === 'string') return new mongoose.Types.ObjectId(v.$oid);
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (FORBIDDEN.has(k)) throw new Error(`האופרטור ${k} אסור`);
      if (sensitivePath(k)) throw new Error(`השדה ${k} אסור לקריאה`);
      out[k] = revive(x);
    }
    return out;
  }
  if (typeof v === 'string' && v[0] === '$' && sensitivePath(v.replace(/^\$+/, ''))) throw new Error(`השדה ${v} אסור לקריאה`);
  if (typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v)) return new mongoose.Types.ObjectId(v);
  return v;
};
const parse = (s, fallback) => {
  if (s == null || s === '') return fallback;
  if (typeof s === 'object') return revive(s);
  try { return revive(JSON.parse(String(s))); } catch (e) {
    if (/אסור/.test(e.message)) throw e;
    throw new Error(`JSON לא תקין: ${String(s).slice(0, 120)}`);
  }
};

// מוחק שדות רגישים מכל עומק
const clean = (v) => {
  if (Array.isArray(v)) return v.map(clean);
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object') {
    if (v._bsontype === 'ObjectId' || v instanceof mongoose.Types.ObjectId) return String(v);
    const out = {};
    for (const [k, x] of Object.entries(v)) if (k !== '__v' && !SENSITIVE.test(k)) out[k] = clean(x);
    return out;
  }
  return v;
};

const MAX_ROWS = 300;
const MAX_CHARS = 40000;
const cap = (rows) => {
  let text = JSON.stringify(rows);
  let n = rows.length;
  while (text.length > MAX_CHARS && n > 1) { n = Math.floor(n * 0.7); text = JSON.stringify(rows.slice(0, n)); }
  return { rows: rows.slice(0, n), truncated: n < rows.length };
};
// רשימה חלקית חייבת להיראות חלקית: בלי זה המודל סיכם 50 שורות כאילו הן הכל
const withTotal = (out, total) => (out.rows.length >= total && !out.truncated ? { ...out, matched: total }
  : { ...out, truncated: true, matched: total, warning: `חלקי: חזרו ${out.rows.length} שורות מתוך ${total}. אסור לספור או לסכם מהרשימה הזו - להשתמש ב-count / aggregate, או ב-compare_player להשוואת שחקנים` });

// ── תוצאה ריקה ──────────────────────────────────────────────────
// "0 שורות" יכול להיות "אין", ויכול להיות חיפוש בפורמט הלא נכון (month: 12
// כשבמסד "2026-12"). המודל לא יכול להבדיל, ולכן כל תוצאה ריקה חוזרת עם
// בדיקה: כמה שורות עונות על כל תנאי לבד, ואילו ערכים באמת קיימים בשדה.
const conditionsOf = (filter) => Object.entries(filter || {}).flatMap(([k, v]) => (k === '$and' && Array.isArray(v) ? v.flatMap(conditionsOf) : k.startsWith('$') ? [] : [[k, v]]));
async function explainEmpty(M, filter) {
  const total = await M.estimatedDocumentCount();
  if (!total) return { meaning: 'האוסף כולו ריק: באמת אין נתונים' };
  const conds = conditionsOf(filter).slice(0, 6);
  if (!conds.length) return { collectionTotal: total };
  const conditions = await Promise.all(conds.map(async ([field, value]) => {
    // בלי המרת סוגים של mongoose - כמו ש-aggregate משווה
    const [alone, values] = await Promise.all([
      M.collection.countDocuments({ [field]: value }, { maxTimeMS: 4000 }).catch(() => null),
      M.aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]).option({ maxTimeMS: 4000 }).catch(() => [])
    ]);
    return { field, matchesAlone: alone, existingValues: clean(values).map((v) => ({ value: v._id === undefined ? null : v._id, rows: v.n })) };
  }));
  const wrong = conditions.filter((c) => c.matchesAlone === 0).map((c) => c.field);
  return {
    collectionTotal: total, conditions, ...(wrong.length ? { suspicious: wrong } : {}),
    meaning: wrong.length
      ? `אף שורה באוסף לא עונה על התנאי ב-${wrong.join(', ')}. להשוות ל-existingValues: אם הפורמט או הסוג שונה - לתקן ולשאול שוב, ולא להסיק ש"אין"`
      : 'כל תנאי לבד קיים, רק השילוב ריק'
  };
}

// השאילתה האחרונה בכל אוסף: אם היא חזרה ריקה בגלל ערך שלא קיים - הסבר, אחרת null
const unresolvedEmpty = (sources = []) => {
  const last = new Map();
  for (const s of sources) if (s.name === 'query_data' && s.data) last.set(s.collection || '', s.data);
  for (const [name, d] of last) if (d.empty?.suspicious) return `ב-${name} ${d.empty.meaning}. ${JSON.stringify(d.empty.conditions).slice(0, 1500)}`;
  return null;
};

// שדה שלא קיים היה מחזיר 0 שורות בשקט
const unknownFields = (M, filter) => conditionsOf(filter).map(([k]) => k).filter((k) => {
  const plain = k.replace(/\.\d+(?=\.|$)/g, '');
  return M.schema.pathType(plain) === 'adhocOrUndefined' && !M.schema.path(plain);
});

/**
 * args: { collection, op: 'find'|'count'|'aggregate', filter, fields, sort, limit, pipeline }
 * filter/sort/pipeline - JSON (מחרוזת). מחזיר { count?, rows?, truncated?, error? }
 */
async function runQuery(args = {}) {
  try {
    const name = String(args.collection || '');
    const M = modelOf(name);
    if (!M) return { error: `אין אוסף בשם "${name}". האוספים: ${Object.keys(COLLECTIONS).join(', ')}` };
    const op = ['find', 'count', 'aggregate'].includes(args.op) ? args.op : (args.pipeline ? 'aggregate' : 'find');
    const limit = Math.min(MAX_ROWS, Math.max(1, Number(args.limit) || MAX_ROWS));
    const fieldError = (f) => {
      const bad = unknownFields(M, f);
      return bad.length ? { error: `אין ב-${name} שדה בשם ${bad.join(', ')}. השדות: ${fieldsOf(name).join(', ')}` } : null;
    };
    if (op === 'count') {
      const f = parse(args.filter, {});
      const bad = fieldError(f);
      if (bad) return bad;
      const count = await M.countDocuments(f).maxTimeMS(8000);
      return count ? { count } : { count, empty: await explainEmpty(M, f) };
    }
    if (op === 'aggregate') {
      const pipeline = parse(args.pipeline, []);
      if (!Array.isArray(pipeline)) return { error: 'pipeline חייב להיות מערך' };
      const first = pipeline[0]?.$match;
      const bad = first && fieldError(first);
      if (bad) return bad;
      for (const st of pipeline) {
        const lk = st && st.$lookup;
        if (lk) {
          const target = Object.keys(COLLECTIONS).find((k) => k === lk.from || modelOf(k)?.collection?.name === lk.from);
          if (!target) return { error: `$lookup מותר רק לאוספים: ${Object.keys(COLLECTIONS).join(', ')}` };
          lk.from = modelOf(target).collection.name;
        }
      }
      const rows = await M.aggregate([...pipeline, { $limit: limit + 1 }]).option({ maxTimeMS: 10000 });
      if (!rows.length) return { rows: [], matched: 0, empty: await explainEmpty(M, first) };
      // שורה אחת מעבר למגבלה = יש עוד
      const out = cap(clean(rows.slice(0, limit)));
      return rows.length > limit || out.truncated ? withTotal(out, rows.length > limit ? `יותר מ-${limit}` : rows.length) : out;
    }
    const filter = parse(args.filter, {});
    const bad = fieldError(filter);
    if (bad) return bad;
    let q = M.find(filter);
    if (args.fields) q = q.select(String(args.fields).split(/[\s,]+/).filter((f) => f && !SENSITIVE.test(f.replace(/^-/, ''))).join(' '));
    const sort = parse(args.sort, null);
    if (sort) q = q.sort(sort);
    const rows = await q.limit(limit).lean().maxTimeMS(8000);
    if (!rows.length) return { rows: [], matched: 0, empty: await explainEmpty(M, filter) };
    const total = rows.length < limit ? rows.length : await M.countDocuments(filter).maxTimeMS(8000);
    return withTotal(cap(clean(rows)), total);
  } catch (e) {
    return { error: e.message.slice(0, 300) };
  }
}

// הלוגים של השרת (services/logBuffer.js) - כמו בלשונית "לוגים"
function serverLogs(args = {}) {
  const { read } = require('./logBuffer');
  const r = read({ level: args.level || 'info', q: String(args.q || ''), limit: Math.min(200, Number(args.limit) || 80) });
  const entries = (r.entries || r.lines || []).map((e) => ({ at: e.at || e.time, level: e.level, text: String(e.message || e.text || '').slice(0, 400) }));
  return cap(entries);
}

module.exports = { COLLECTIONS, HIDDEN, unresolvedEmpty, fieldsOf, conditionsOf, unknownFields, explainEmpty, withTotal, schemaText, runQuery, serverLogs, clean, revive };
