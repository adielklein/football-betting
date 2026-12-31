// הצעות לשם שבוע: כל הזרימה, מהעובדות ועד הלמידה.
//
// - עובדות: מה משוחק בחלון (365, כל התחרויות הפעילות). משותף לכל הליגות.
// - כללים: מההיסטוריה של הליגה עצמה (services/weekNaming.js) - מהירים,
//   ומחושבים תמיד מחדש כדי שהמספור יהיה נכון גם רגע אחרי שבוע שנפתח.
// - AI: ניסוחים בסגנון של הליגה (services/weekNamesAi.js). איטי, ולכן
//   מוכן מראש: כל לילה ב-00:05 לכל ליגה פעילה, ואחרי כל שבוע שנפתח בה.
// - למידה: כל שבוע שנפתח נרשם (WeekNameFeedback) - מה הוצע ומה נבחר.
//   ממנו כל ליגה לומדת לבד: איזה מקור המנהל שלה בוחר (וזה מה שיוצג
//   ראשון), ואילו הצעות הוא תיקן ואיך (נשלח ל-AI כדוגמאות). ההיסטוריה של
//   השמות עצמה מלמדת את הכללים את הסגנון והמספור של כל ליגה בנפרד.

const naming = require('./weekNaming');
const { aiSuggestions } = require('./weekNamesAi');

const Week = () => require('../models/Week');
const Cache = () => require('../models/WeekNameCache');
const Feedback = () => require('../models/WeekNameFeedback');

const norm = (s) => String(s || '').replace(/["״׳']/g, '').replace(/\s+/g, ' ').trim();
const FACTS_TTL = 6 * 3600 * 1000; // לוח המשחקים משתנה לאט

// ── עובדות ───────────────────────────────────────────────────────
async function fetchFacts(from, to) {
  const League = require('../models/League');
  const { fetchUpcomingFixtures } = require('./scores365Api');
  const leagues = (await League.find({ active: true, scores365CompetitionId: { $ne: null } }).lean()).filter((l) => !require('./israeliCompetitions').isMinor(l));
  const fixturesByLeague = [];
  const queue = [...leagues];
  const worker = async () => {
    while (queue.length) {
      const league = queue.shift();
      try {
        const fixtures = await fetchUpcomingFixtures({ scores365CompetitionId: league.scores365CompetitionId, fromDate: from, toDate: to, includePast: true });
        fixturesByLeague.push({ league, fixtures });
      } catch (e) { /* תחרות שלא ענתה - בלעדיה */ }
    }
  };
  const deadline = new Promise((resolve) => setTimeout(resolve, 15000));
  await Promise.race([Promise.all(Array.from({ length: 6 }, worker)), deadline]);
  queue.length = 0;
  return naming.weekFacts({ from, to, fixturesByLeague: [...fixturesByLeague] });
}

async function factsFor(from, to, { fresh = false } = {}) {
  if (!fresh) {
    const hit = await Cache().findOne({ leagueId: null, from, to }).lean();
    if (hit?.facts && Date.now() - new Date(hit.createdAt) < FACTS_TTL) return hit.facts;
  }
  const facts = await fetchFacts(from, to);
  await Cache().updateOne({ leagueId: null, from, to }, { $set: { facts, createdAt: new Date() } }, { upsert: true });
  return facts;
}

// ── למידה ────────────────────────────────────────────────────────
const historyOf = (leagueId) => Week().find({ privateLeagueId: leagueId }, 'name season month createdAt').sort({ createdAt: -1 }).limit(40).lean();

// מה הליגה למדה עד עכשיו: מי מנצח (כללים / AI), ואילו הצעות תוקנו
async function learned(leagueId) {
  const recent = await Feedback().find({ leagueId }).sort({ createdAt: -1 }).limit(20).lean();
  const wins = { rules: 0, ai: 0, own: 0 };
  for (const f of recent) wins[f.pickedSource] = (wins[f.pickedSource] || 0) + 1;
  const corrections = recent
    .filter((f) => f.pickedIndex !== 0 && f.suggested?.length)
    .slice(0, 8)
    .map((f) => ({ suggested: f.suggested[0].name, chosen: f.chosen, dayKind: f.dayKind }));
  // AI ראשון רק כשהמנהל של הליגה בחר בו יותר מבהצעת הכללים, על פני 3 שבועות לפחות
  const aiFirst = wins.ai >= 3 && wins.ai > wins.rules;
  return { wins, corrections, aiFirst, samples: recent.length };
}

// ── AI (מוכן מראש) ───────────────────────────────────────────────
async function prepareAi({ leagueId, from, to, facts, history, rules, lesson, userId = 'cron' }) {
  const ai = await aiSuggestions({ facts, history: history.slice(0, 25), rules: rules.slice(0, 5), corrections: lesson.corrections, userId });
  if (ai.status === 'ok') {
    await Cache().updateOne({ leagueId, from, to },
      { $set: { ai: ai.suggestions.map(({ name, why }) => ({ name, why })), aiStatus: 'ok', createdAt: new Date() } }, { upsert: true });
  }
  return ai;
}

// ── הבקשה מהאפליקציה ─────────────────────────────────────────────
async function suggest({ leagueId, from, to, userId }) {
  const options = naming.windows(naming.israelToday());
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  from = isDate(from) ? from : options[0].from;
  to = isDate(to) ? to : options[0].to;
  if (to < from) [from, to] = [to, from];

  const [facts, history, lesson, cached] = await Promise.all([
    factsFor(from, to), historyOf(leagueId), learned(leagueId),
    Cache().findOne({ leagueId, from, to }).lean()
  ]);
  const rules = naming.ruleSuggestions(facts, history);

  // הכנה מראש תקפה רק אם לא נפתח שבוע בליגה מאז (אחרת המספור השתנה)
  const lastWeekAt = history[0]?.createdAt ? new Date(history[0].createdAt) : null;
  const fresh = cached?.ai && (!lastWeekAt || new Date(cached.createdAt) > lastWeekAt);
  let ai;
  if (fresh) ai = { suggestions: cached.ai.map((s) => ({ ...s, source: 'ai' })), status: 'ok', cached: true };
  else ai = await prepareAi({ leagueId, from, to, facts, history, rules, lesson, userId });

  const first = lesson.aiFirst && ai.suggestions[0] ? [ai.suggestions[0]] : rules.slice(0, 1);
  const seen = new Set();
  const suggestions = [...first, ...rules.slice(0, 1), ...ai.suggestions, ...rules.slice(1)].filter((s) => {
    const key = norm(s.name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 5);

  return {
    from, to, month: facts.month, season: facts.season, facts, suggestions, windows: options,
    ai: ai.status, aiCached: !!ai.cached,
    learning: { samples: lesson.samples, aiFirst: lesson.aiFirst }
  };
}

// ── רישום הבחירה (מ-POST /weeks) ─────────────────────────────────
async function recordChoice({ leagueId, week, meta }) {
  if (!meta || !Array.isArray(meta.suggested) || !week?.name) return;
  const suggested = meta.suggested
    .filter((s) => s && typeof s.name === 'string')
    .slice(0, 5)
    .map((s) => ({ name: s.name.slice(0, 60), source: s.source === 'ai' ? 'ai' : 'rules' }));
  if (!suggested.length) return;
  const idx = suggested.findIndex((s) => norm(s.name) === norm(week.name));
  await Feedback().create({
    leagueId, weekId: week._id,
    from: String(meta.from || '').slice(0, 10), to: String(meta.to || '').slice(0, 10),
    dayKind: ['weekend', 'midweek', 'mixed'].includes(meta.dayKind) ? meta.dayKind : undefined,
    suggested, chosen: week.name, pickedIndex: idx, pickedSource: idx < 0 ? 'own' : suggested[idx].source
  });
}

// אחרי שבוע שנפתח: ההכנה של הליגה כבר לא בתוקף - מכינים מחדש ברקע
async function refreshLeague(leagueId) {
  for (const w of naming.windows(naming.israelToday())) {
    const [facts, history, lesson] = await Promise.all([factsFor(w.from, w.to), historyOf(leagueId), learned(leagueId)]);
    const rules = naming.ruleSuggestions(facts, history);
    await prepareAi({ leagueId, from: w.from, to: w.to, facts, history, rules, lesson });
  }
}

// ── הכנה לילית (cron 00:05) ──────────────────────────────────────
// ליגות פעילות שנפתח בהן שבוע ב-60 הימים האחרונים, או שנוצרו לאחרונה
const MAX_LEAGUES = 25;
async function prepareAll() {
  const gemini = require('./gemini');
  const PrivateLeague = require('../models/PrivateLeague');
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000);
  const busy = await Week().distinct('privateLeagueId', { createdAt: { $gte: since } });
  const leagues = await PrivateLeague.find({ active: { $ne: false }, $or: [{ _id: { $in: busy } }, { createdAt: { $gte: since } }] }, '_id').limit(MAX_LEAGUES).lean();
  const report = { windows: 0, leagues: leagues.length, ai: 0, failed: 0 };
  for (const w of naming.windows(naming.israelToday())) {
    const facts = await factsFor(w.from, w.to, { fresh: true });
    report.windows++;
    if (!gemini.isEnabled()) continue;
    for (const { _id } of leagues) {
      const [history, lesson] = await Promise.all([historyOf(_id), learned(_id)]);
      const rules = naming.ruleSuggestions(facts, history);
      const ai = await prepareAi({ leagueId: _id, from: w.from, to: w.to, facts, history, rules, lesson });
      if (ai.status === 'ok') report.ai++; else report.failed++;
      await new Promise((r) => setTimeout(r, 1500)); // לא להציף את המכסה החינמית
    }
  }
  return report;
}

// שם מוצע לכל חלון לפי הכללים בלבד (בלי AI) - לסוכן (services/goliAgent.js)
async function quickNames(leagueId) {
  const history = await historyOf(leagueId);
  const out = [];
  for (const w of naming.windows(naming.israelToday())) {
    try {
      const facts = await factsFor(w.from, w.to);
      const top = naming.ruleSuggestions(facts, history)[0];
      out.push({ ...w, name: top?.name || null, comps: facts.competitions.map((c) => c.name) });
    } catch (e) { out.push({ ...w, name: null, comps: [] }); }
  }
  return out;
}

module.exports = { suggest, quickNames, recordChoice, refreshLeague, prepareAll, learned, norm };
