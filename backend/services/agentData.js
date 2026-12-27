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

const COLLECTIONS = {
  users: { model: 'User', about: 'משתמשים (שחקנים, מנהלים, McCannkey=bot)' },
  weeks: { model: 'Week', about: 'שבועות הימורים. privateLeagueId = הליגה הפרטית' },
  matches: { model: 'Match', about: 'משחקים בשבוע: קבוצות, תאריך, תוצאה (result), יחסים (odds). leagueId = תחרות כדורגל' },
  bets: { model: 'Bet', about: 'הימורים: prediction (הניחוש), points (הנקודות שנקבעו)' },
  scores: { model: 'Score', about: 'ניקוד שבועי לשחקן: weeklyScore, totalScore (מצטבר בליגה)' },
  boosts: { model: 'Boost', about: 'משחק הבוסט של שחקן בשבוע (כלל ליגה)' },
  leagues: { model: 'PrivateLeague', about: 'ליגות פרטיות (ליגות של חברים) והגדרות שלהן' },
  memberships: { model: 'Membership', about: 'מי חבר באיזו ליגה פרטית ובאיזה תפקיד' },
  exclusions: { model: 'MonthExclusion', about: 'שחקנים שלא משתתפים בחודש (הוחרגו מהטבלה החודשית). month = מספר 1-12, season = "2026-27". לשאלה מי משתתף - month_status' },
  competitions: { model: 'League', about: 'תחרויות כדורגל (פרמייר ליג, ליגת העל...)' },
  activity: { model: 'ActivityLog', about: 'יומן פעילות שחקנים: כניסות, הימורים, שינויים' },
  audit: { model: 'AuditLog', about: 'יומן פעולות מנהלים' },
  pushes: { model: 'SentPush', about: 'התראות פוש שנשלחו, למי הגיעו ומי לחץ' },
  payments: { model: 'Payment', about: 'תשלומים חודשיים בליגות. month = טקסט "YYYY-MM", status = paid (אושר) / pending (סימן ששילם, ממתין לאישור); אין רשומה = לא שולם. לשאלה מי שילם - month_status' },
  agent_chats: { model: 'AgentChat', about: 'שיחות עם רובוגול' }
};

const SENSITIVE = /^(password|passwordPlain|tokenVersion|subscription|subscriptions|endpoint|keys|p256dh|auth|email|inviteCode|token|tokens|refreshToken)$/i;
const FORBIDDEN = new Set(['$where', '$function', '$accumulator', '$out', '$merge', '$graphLookup', '$unionWith', '$currentOp', '$listSessions', '$collStats', '$indexStats', '$planCacheStats']);

const modelOf = (name) => {
  const c = COLLECTIONS[name];
  if (!c) return null;
  try { return mongoose.model(c.model); } catch (e) { return require(`../models/${c.model}`); }
};

// השדות של כל אוסף - לתיאור במערכת של המודל
const fieldsOf = (name) => {
  const M = modelOf(name);
  if (!M) return [];
  return Object.keys(M.schema.paths)
    .filter((p) => p !== '__v' && !/^(liveSnapshot|pushSettings|liveLog|notifiedEvents|kitColors|matchRemindersSent|managerAlertsSent|managerNudgesSent|lockRemindersSent)/.test(p) && !p.split('.').some((x) => SENSITIVE.test(x)))
    .map((p) => {
      const t = M.schema.paths[p];
      const ref = t.options?.ref || t.caster?.options?.ref;
      return ref ? `${p}→${Object.keys(COLLECTIONS).find((k) => COLLECTIONS[k].model === ref) || ref}` : p;
    });
};
const schemaText = () => Object.keys(COLLECTIONS)
  .map((k) => `- ${k}: ${COLLECTIONS[k].about}. שדות: ${fieldsOf(k).join(', ')}`)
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
      out[k] = revive(x);
    }
    return out;
  }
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
    if (op === 'count') return { count: await M.countDocuments(parse(args.filter, {})).maxTimeMS(8000) };
    if (op === 'aggregate') {
      const pipeline = parse(args.pipeline, []);
      if (!Array.isArray(pipeline)) return { error: 'pipeline חייב להיות מערך' };
      for (const st of pipeline) {
        const lk = st && st.$lookup;
        if (lk) {
          const target = Object.keys(COLLECTIONS).find((k) => k === lk.from || modelOf(k)?.collection?.name === lk.from);
          if (!target) return { error: `$lookup מותר רק לאוספים: ${Object.keys(COLLECTIONS).join(', ')}` };
          lk.from = modelOf(target).collection.name;
        }
      }
      const rows = await M.aggregate([...pipeline, { $limit: limit + 1 }]).option({ maxTimeMS: 10000 });
      // שורה אחת מעבר למגבלה = יש עוד
      const out = cap(clean(rows.slice(0, limit)));
      return rows.length > limit || out.truncated ? withTotal(out, rows.length > limit ? `יותר מ-${limit}` : rows.length) : out;
    }
    const filter = parse(args.filter, {});
    let q = M.find(filter);
    if (args.fields) q = q.select(String(args.fields).split(/[\s,]+/).filter((f) => f && !SENSITIVE.test(f.replace(/^-/, ''))).join(' '));
    const sort = parse(args.sort, null);
    if (sort) q = q.sort(sort);
    const rows = await q.limit(limit).lean().maxTimeMS(8000);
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

module.exports = { COLLECTIONS, withTotal, schemaText, runQuery, serverLogs, clean, revive };
