// 🎬 שידור חוזר של גול: כל מה ש-365 יודעים על כל שער, במטרים, מוכן לציור
// (frontend/src/three/replay). מאיפה בעטו, איפה הכדור נכנס, הרגל, המבשל, ומי
// היה על הדשא באותה דקה. התנועה עצמה והעמידה המדויקת של השחקנים לא קיימות
// בנתונים - האפליקציה משלימה אותן, וכותבת שזו המחשה.
//
// 365 מודדים כל בעיטה ביחס לכיוון ההתקפה של הבועט, באחוזים מהמגרש:
//   side - עומק (100 = קו השער), line - רוחב (0 = צד ימין של הבועט)
//   outcome.y - רוחב בתוך השער באותו סולם, outcome.z - גובה (38 ≈ המשקוף)
// בשער עצמי זה אותו כיוון, כלומר הכדור נכנס דווקא בצד של side=0.
const VERSION = 4;
const LEN = 105, WID = 68, BAR_Z = 38, BAR_M = 2.44;
const LIVE_MS = 25 * 1000;
const GIVE_UP_MS = 6 * 60 * 60 * 1000; // משחק ישן שלא הגיעו לו כל המיקומים
const LOST_MS = 3 * 24 * 60 * 60 * 1000; // אחרי זה גם רשימת אירועים חסרה כבר לא תתמלא
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);

// "90 + 5'" -> { base: 90, added: 5 }
const parseTime = (s) => {
  const m = /^(\d+)(?:\+(\d+))?/.exec(String(s || '').replace(/\s/g, ''));
  return m ? { base: Number(m[1]), added: Number(m[2] || 0) } : null;
};
const minuteText = (t) => (t.added ? `${t.base}+${t.added}'` : `${t.base}'`);
// שם לחולצה, באנגלית: "nana-antwi" -> "ANTWI"
const shirtName = (m) => String(m?.nameForURL || '').split('-').filter(Boolean).pop()?.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 12) || '';
const KIND = { פנדל: 'pen', קרן: 'corner', 'בעיטה חופשית': 'free', 'התקפה מתפרצת': 'counter' };

function onPitch(game, minute) {
  const out = [];
  [game.homeCompetitor, game.awayCompetitor].forEach((c, side) => {
    const numbers = new Map((game.members || []).map((m) => [m.id, m.jerseyNumber]));
    const spot = new Map();
    for (const m of c?.lineups?.members || []) if (m.status === 1 && m.yardFormation) spot.set(m.id, { line: m.yardFormation.fieldLine, side: m.yardFormation.fieldSide });
    for (const e of game.events || []) {
      if (e.competitorId !== c.id || Number(e.gameTime) + Number(e.addedTime || 0) / 100 >= minute) continue;
      const type = e.eventType?.name;
      // בחילוף: playerId נכנס, extraPlayers[0] יוצא
      if (type === 'Substitution') { const from = e.extraPlayers?.[0]; if (spot.has(from)) { spot.set(e.playerId, spot.get(from)); spot.delete(from); } }
      else if (/אדום/.test(String(type)) || /אדום/.test(String(e.eventType?.subTypeName))) spot.delete(e.playerId);
    }
    for (const [id, p] of spot) out.push({ id, h: side, no: numbers.get(id) > 0 ? numbers.get(id) : 0, line: p.line ?? 50, side: p.side ?? 50 });
  });
  return out;
}

// השם שעל השלטים באצטדיון: בישראל בעברית, בחו"ל באנגלית (shortName של 365 הוא
// תמיד באנגלית: "tottenham-hotspur-stadium"). אין שם באנגלית = בלי שם
const ISRAEL = 6;
function boardName(venue) {
  if (!venue) return '';
  if (venue.country === ISRAEL) return venue.name || '';
  const slug = String(venue.shortName || '').replace(/\(.*?\)/g, '').replace(/-+/g, ' ').trim();
  const text = slug || venue.name || '';
  return /[\u0590-\u05ff]/.test(text) ? '' : text.toUpperCase();
}

/** התשובה הגולמית של 365 על משחק -> { home, away, venue, goals, final } */
function buildReplays(game, now = Date.now()) {
  if (!game?.homeCompetitor || !game?.awayCompetitor) return null;
  const members = new Map((game.members || []).map((m) => [m.id, m]));
  const subs = new Map((game.chartEvents?.eventSubTypes || []).map((s) => [s.value, s.name]));
  const shots = (game.chartEvents?.events || []).filter((s) => s.outcome?.name === 'גול' && num(s.side) != null && num(s.line) != null && num(s.outcome.y) != null && num(s.outcome.z) != null);
  const used = new Set();
  const events = (game.events || []).filter((e) => e.eventType?.id === 1);
  const score = [0, 0];
  const goals = events.map((e, i) => {
    const benefit = e.competitorId === game.homeCompetitor.id ? 0 : 1;
    score[benefit]++;
    const own = e.eventType.subTypeName === 'עצמי', pen = e.eventType.subTypeName === 'פנדל';
    const t = { base: Number(e.gameTime) || 0, added: Number(e.addedTime) || 0 };
    const total = t.base + t.added;
    // אותו שחקן, הדקה הכי קרובה: הדקה ביומן ובנתוני הבעיטות יכולה לזוז באחת
    const shot = shots.filter((s) => !used.has(s) && s.playerId === e.playerId)
      .map((s) => { const p = parseTime(s.time); return { s, d: p ? Math.abs(p.base + p.added - total) : 99 }; })
      .filter((x) => x.d <= 2).sort((a, b) => a.d - b.d)[0]?.s;
    if (!shot) return null;
    used.add(shot);
    const p = members.get(e.playerId), a = own ? null : members.get(e.extraPlayers?.[0]);
    const side = num(shot.side), line = num(shot.line), y = num(shot.outcome.y), z = num(shot.outcome.z);
    const flip = own ? -1 : 1; // בשער עצמי מסתכלים על השער השני
    const on = onPitch(game, t.base + t.added / 100);
    const person = (m) => m && { no: m.jerseyNumber > 0 ? m.jerseyNumber : 0, name: m.shortName || m.name || '', full: m.name || '', shirt: shirtName(m) };
    return {
      id: `${i}-${e.playerId}`, h: benefit, own, minute: minuteText(t), score: [...score],
      scorer: person(p) || { no: 0, name: '', full: '', shirt: '' }, assist: person(a) || null,
      body: shot.bodyPart === 'נגיחה' ? 'H' : /שמאל/.test(shot.bodyPart || '') ? 'L' : 'R',
      kind: pen ? 'pen' : KIND[subs.get(shot.subType)] || 'open',
      x: r2(((50 - line) / 100) * WID * flip), z: r2(((own ? side : 100 - side) / 100) * LEN),
      ex: r2(((50 - y) / 100) * WID * flip), ey: r2(Math.min(BAR_M - 0.12, Math.max(0.11, (z / BAR_Z) * BAR_M))),
      xg: num(shot.xg),
      // שאר השחקנים: [קבוצה, מספר, עומק במערך 0-100, צד 0-100]
      on: on.filter((q) => q.id !== e.playerId && q.id !== e.extraPlayers?.[0]).map((q) => [q.h, q.no, Math.round(q.line), Math.round(q.side)])
    };
  }).filter(Boolean);
  const finished = game.statusGroup === 4;
  const age = now - new Date(game.startTime || now).getTime();
  // 365 מחזירים לפעמים תשובה בלי רשימת האירועים. בלי ההשוואה לתוצאה זה נראה
  // כמו משחק בלי שערים, נשמר כסופי, והשידורים נעלמים לתמיד
  const a = num(game.homeCompetitor.score), b = num(game.awayCompetitor.score);
  const whole = a == null || b == null || a < 0 || b < 0 ? events.length > 0 : events.length >= a + b; // בפנדלים להכרעה יש יותר
  const final = finished && ((whole && (goals.length === events.length || age > GIVE_UP_MS)) || age > LOST_MS);
  return { home: game.homeCompetitor.name, away: game.awayCompetitor.name, venue: boardName(game.venue), goals, final, whole };
}

// 🧤 מה השוער עשה, לפי התיאור הכתוב. לכל שער שנמצא לו תיאור: told, ואם התיאור
// חד-משמעי גם keeper (services/keeperText.js)
function addKeepers(goals, texts) {
  const { readKeeper } = require('./keeperText');
  const left = [...(texts?.goals || [])];
  return goals.map((g) => {
    const pid = Number(g.id.split('-')[1]), min = parseInt(g.minute, 10);
    const i = left.findIndex((t) => t.playerId === pid && Math.abs(t.minute - min) <= 1);
    if (i < 0) return g;
    const keeper = readKeeper(left.splice(i, 1)[0].text, texts.keepers);
    return { ...g, told: true, ...(keeper && { keeper }) };
  });
}

const stripId = (id) => (/^365_\d+$/.test(String(id || '')) ? String(id).slice(4) : /^\d+$/.test(String(id || '')) ? String(id) : null);
const inflight = new Map();

// מהמסד אם הוא סופי או טרי, אחרת מ-365. כמה מבקשים יחד = פנייה אחת
async function loadGame(externalId, { fetchGame = require('./scores365Api').fetchRawGame, fetchTexts = require('./scores365Api').fetchGoalTexts, Model = require('../models/GoalReplay'), now = Date.now() } = {}) {
  const gameId = stripId(externalId);
  if (!gameId) return null;
  const saved = await Model.findOne({ gameId }).lean();
  const same = saved && saved.v === VERSION;
  if (same && (saved.final || now - new Date(saved.at).getTime() < LIVE_MS)) return saved;
  if (!inflight.has(gameId)) {
    inflight.set(gameId, (async () => {
      const built = buildReplays(await fetchGame(gameId), now);
      if (!built) return saved;
      const { whole, ...rest } = built;
      if (!whole) console.warn(`🎬 [replay] ${gameId}: תשובה חלקית מ-365 (${rest.goals.length} שערים)`);
      // תשובה חלקית לא מוחקת שערים שכבר יש
      if (!whole && saved?.goals?.length > rest.goals.length) return saved;
      // שער שכבר יש לו תיאור לא נקרא שוב
      const known = new Map((same ? saved.goals : []).filter((g) => g.told).map((g) => [g.id, g]));
      rest.goals = rest.goals.map((g) => (known.has(g.id) ? { ...g, told: true, ...(known.get(g.id).keeper && { keeper: known.get(g.id).keeper }) } : g));
      if (rest.goals.some((g) => !g.told)) {
        const texts = await fetchTexts(gameId).catch((err) => { console.warn(`🧤 [replay] ${gameId}: ${err.message}`); return null; });
        if (texts) { const add = addKeepers(rest.goals.filter((g) => !g.told), texts); rest.goals = rest.goals.map((g) => add.find((x) => x.id === g.id) || g); }
      }
      const doc = { gameId, v: VERSION, ...rest, at: new Date(now) };
      await Model.updateOne({ gameId }, { $set: doc }, { upsert: true });
      return doc;
    })().catch((err) => { console.warn(`🎬 [replay] ${gameId}: ${err.message}`); return saved; }).finally(() => inflight.delete(gameId)));
  }
  return inflight.get(gameId);
}

// בסדר שלנו: team 1 / 2, והתוצאה הפוכה אם אצלנו הבית והחוץ הפוכים
function orient(doc, match) {
  if (!doc?.goals?.length) return null;
  const { detectOrientation } = require('../utils/teamMatch');
  const o = detectOrientation(match.team1, match.team2, doc.home, doc.away);
  const flip = o.flipped && o.confident;
  const team = (h) => (flip ? 1 - h : h) + 1;
  return {
    venue: doc.venue || '',
    goals: doc.goals.map(({ h, on, score, told, ...g }) => ({ ...g, team: team(h), score: flip ? [score[1], score[0]] : score, on: (on || []).map(([q, ...rest]) => [team(q), ...rest]) }))
  };
}

/** { matchId: { venue, goals } } לכל משחקי השבוע שהתחילו */
async function replaysForMatches(matches, deps = {}) {
  const now = deps.now || Date.now();
  const list = matches.filter((m) => stripId(m.externalId) && m.fullDate && new Date(m.fullDate).getTime() <= now);
  const out = {};
  const queue = [...list];
  const games = new Map();
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const m = queue.shift();
      const id = stripId(m.externalId);
      if (!games.has(id)) games.set(id, loadGame(id, deps)); // אותו משחק בכמה שבועות
      const r = orient(await games.get(id), m);
      if (r) out[String(m._id)] = r;
    }
  }));
  return out;
}

module.exports = { buildReplays, boardName, replaysForMatches, orient, parseTime, stripId, loadGame, addKeepers, VERSION };
