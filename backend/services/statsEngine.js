// מנוע השאלות של רובוגול (הכלי stats). כל הימור הוא שורה אחת עם כל מה שאפשר
// לשאול עליו (שחקן, תחרות, קבוצה, שבוע, ניחוש, תוצאה, נקודות...), וגם משחק
// שלא הימרו עליו הוא שורה. המודל רק מתרגם את השאלה לסינון, קיבוץ ומדדים -
// את כל הספירה עושה הקוד כאן, על כל השורות.
const { pickCompetitions } = require('./playerCompare');

const MONTHS = ['', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const OUTCOME = { home: 'ניצחון בית', draw: 'תיקו', away: 'ניצחון חוץ' };
const norm = (s) => String(s == null ? '' : s).replace(/["'׳״`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const round1 = (n) => Math.round((n + Number.EPSILON) * 10) / 10;
const outcomeOf = (a, b) => (a > b ? 'home' : a < b ? 'away' : 'draw');
const has = (r) => !!r && r.team1Goals != null && r.team2Goals != null;
const ilParts = (d) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: WEEKDAYS[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)] };
};

// ── השורות ───────────────────────────────────────────────────────
/**
 * data: { users, memberships, weeks, matches, bets, boosts, exclusions, competitions, leagues } - כמו שהם במסד
 */
function buildFacts(data) {
  const id = String;
  const map = (list) => new Map((list || []).map((x) => [id(x._id), x]));
  const users = map(data.users); const weeks = map(data.weeks); const comps = map(data.competitions); const leagues = map(data.leagues);
  const boosts = new Set((data.boosts || []).map((b) => `${b.userId}:${b.matchId}`));
  const excl = new Set((data.exclusions || []).map((e) => `${e.privateLeagueId}:${e.userId}:${e.month}:${e.season}`));
  const byMatch = new Map();
  for (const b of data.bets || []) {
    if (!byMatch.has(id(b.matchId))) byMatch.set(id(b.matchId), new Map());
    byMatch.get(id(b.matchId)).set(id(b.userId), b);
  }
  const matches = (data.matches || []).filter((m) => weeks.has(id(m.weekId)));
  const at = (m) => (m.fullDate ? new Date(m.fullDate).getTime() : 0);
  // ממתי כל שחקן בליגה: ההצטרפות, או ההימור הראשון אם היה לפניה (ההצטרפות
  // של השחקנים הוותיקים נרשמה רק כשהליגות הפרטיות נוצרו)
  const from = new Map(); const until = new Map();
  for (const mb of data.memberships || []) {
    const k = `${mb.privateLeagueId}:${mb.userId}`;
    from.set(k, new Date(mb.joinedAt || 0).getTime());
    if (mb.active === false) until.set(k, new Date(mb.removedAt || 0).getTime());
  }
  for (const m of matches) {
    for (const u of (byMatch.get(id(m._id)) || new Map()).keys()) {
      const k = `${weeks.get(id(m.weekId)).privateLeagueId}:${u}`;
      from.set(k, Math.min(from.has(k) ? from.get(k) : Infinity, at(m)));
    }
  }
  const people = new Map(); // ליגה -> שחקנים
  for (const k of from.keys()) { const [l, u] = k.split(':'); if (users.has(u)) people.set(l, [...(people.get(l) || []), u]); }

  const facts = [];
  for (const m of matches) {
    const w = weeks.get(id(m.weekId)); const lid = id(w.privateLeagueId);
    const mb = byMatch.get(id(m._id)) || new Map();
    const finished = has(m.result);
    const outcome = finished ? outcomeOf(m.result.team1Goals, m.result.team2Goals) : null;
    const picks = {};
    for (const [u, b] of mb) if (users.get(u)?.role === 'player') { const o = outcomeOf(b.prediction.team1Goals, b.prediction.team2Goals); picks[o] = (picks[o] || 0) + 1; }
    const when = m.fullDate ? ilParts(m.fullDate) : {};
    const base = {
      matchId: id(m._id), at: at(m), weekId: id(w._id), weekAt: new Date(w.createdAt || 0).getTime(), leagueId: lid,
      league: leagues.get(lid)?.name || '', competition: comps.get(id(m.leagueId))?.name || 'לא ידוע', competitionId: id(m.leagueId),
      home_team: m.team1, away_team: m.team2, teams: [m.team1, m.team2], match: `${m.team1} - ${m.team2}`,
      week: `${w.name} (${MONTHS[w.month] || w.month} ${w.season || ''})`, weekName: w.name, month: `${MONTHS[w.month] || w.month} ${w.season || ''}`, monthNum: w.month, season: w.season || '',
      date: when.date || null, weekday: when.weekday || null, hour: when.hour ?? null, finished,
      result: finished ? `${m.result.team1Goals} - ${m.result.team2Goals}` : null, outcome: outcome && OUTCOME[outcome], goals: finished ? m.result.team1Goals + m.result.team2Goals : null,
      winner: outcome === 'home' ? m.team1 : outcome === 'away' ? m.team2 : outcome ? 'תיקו' : null
    };
    const start = base.at;
    const everyone = new Set([...mb.keys(), ...(people.get(lid) || [])]);
    for (const u of everyone) {
      const user = users.get(u);
      if (!user || user.role === 'admin') continue;
      const b = mb.get(u); const k = `${lid}:${u}`;
      if (!b && (!start || start < from.get(k) || (until.has(k) && start > until.get(k)))) continue;
      const f = { ...base, player: user.name, playerId: u, bot: user.role === 'bot', has_bet: !!b, excluded: excl.has(`${lid}:${u}:${w.month}:${w.season}`) };
      if (b) {
        const { team1Goals: x, team2Goals: y } = b.prediction; const o = outcomeOf(x, y);
        Object.assign(f, {
          prediction: `${x} - ${y}`, predicted_outcome: OUTCOME[o], picked: o === 'home' ? m.team1 : o === 'away' ? m.team2 : 'תיקו', predicted_goals: x + y,
          points: finished ? Number(b.points) || 0 : null, exact: finished && x === m.result.team1Goals && y === m.result.team2Goals, hit: finished && o === outcome,
          goal_error: finished ? Math.abs(x - m.result.team1Goals) + Math.abs(y - m.result.team2Goals) : null,
          alone: picks[o] === 1 && user.role === 'player', boost: boosts.has(`${u}:${m._id}`),
          bet_hours_before: b.createdAt && start ? round1((start - new Date(b.createdAt).getTime()) / 36e5) : null
        });
      }
      facts.push(f);
    }
  }
  facts.sort((a, b) => a.at - b.at || a.matchId.localeCompare(b.matchId));
  // מי ניצח כל שבוע (שבוע שכל המשחקים שלו הסתיימו), בלי מוחרגים ובוט
  const open = new Set(matches.filter((m) => !has(m.result) && !m.postponed).map((m) => id(m.weekId)));
  const table = new Map();
  for (const f of facts) if (f.has_bet && f.finished && !f.bot && !f.excluded && !open.has(f.weekId)) { const t = table.get(f.weekId) || new Map(); t.set(f.playerId, (t.get(f.playerId) || 0) + f.points); table.set(f.weekId, t); }
  const winners = new Map([...table].map(([w, t]) => { const top = Math.max(...t.values()); return [w, new Set(top > 0 ? [...t].filter(([, p]) => Math.abs(p - top) < 0.05).map(([u]) => u) : [])]; }));
  for (const f of facts) f.won_week = !!winners.get(f.weekId)?.has(f.playerId);
  return facts;
}

// ── מדדים ────────────────────────────────────────────────────────
const sum = (l, k) => l.reduce((s, f) => s + (f[k] || 0), 0);
const uniq = (l, k) => new Set(l.map((f) => f[k])).size;
const longest = (l, ok) => { let best = 0; let cur = 0; for (const f of l) { cur = ok(f) ? cur + 1 : 0; best = Math.max(best, cur); } return best; };
const current = (l, ok) => { let n = 0; for (let i = l.length - 1; i >= 0 && ok(l[i]); i--) n++; return n; };
const pct = (n, d) => (d ? round1((n / d) * 100) : null);
const avg = (l, k) => { const v = l.filter((f) => f[k] != null); return v.length ? Math.round((sum(v, k) / v.length) * 100) / 100 : null; };
// d = הימורים על משחקים שהסתיימו, לפי סדר הזמן; all = כל השורות בקבוצה
const METRICS = {
  bets: ['הימורים', (d) => d.length, 'הימורים על משחקים שהסתיימו'],
  points: ['נקודות', (d) => round1(sum(d, 'points')), 'סכום הנקודות'],
  avg_points: ['ממוצע למשחק', (d) => avg(d, 'points'), 'נקודות בממוצע להימור'],
  exact: ['בול', (d) => d.filter((f) => f.exact).length, 'תוצאה מדויקת'],
  hits: ['פגיעות', (d) => d.filter((f) => f.hit).length, 'כיוון נכון, כולל בולים'],
  direction_only: ['כיוון בלבד', (d) => d.filter((f) => f.hit && !f.exact).length, 'כיוון נכון בלי בול'],
  misses: ['פספוסים', (d) => d.filter((f) => !f.hit).length, 'כיוון לא נכון'],
  hit_rate: ['% פגיעה', (d) => pct(d.filter((f) => f.hit).length, d.length), 'אחוז כיוון נכון, כולל בולים'],
  exact_rate: ['% בול', (d) => pct(d.filter((f) => f.exact).length, d.length), 'אחוז בולים'],
  missing: ['חסרים', (d, all) => all.filter((f) => f.finished && !f.has_bet && !f.excluded).length, 'משחקים שהסתיימו ולא הימרו עליהם (בלי חודשים שהוחרגו בהם)'],
  pending: ['עוד לא הסתיימו', (d, all) => all.filter((f) => f.has_bet && !f.finished).length, 'הימורים על משחקים שעוד לא הסתיימו'],
  matches: ['משחקים', (d, all) => new Set(all.map((f) => f.matchId)).size, 'משחקים שונים'],
  players: ['שחקנים', (d) => uniq(d, 'playerId'), 'שחקנים שונים שהימרו'],
  weeks: ['שבועות', (d) => uniq(d, 'weekId'), 'שבועות שונים שהימרו בהם'],
  weeks_won: ['שבועות במקום ראשון', (d) => new Set(d.filter((f) => f.won_week).map((f) => `${f.playerId}:${f.weekId}`)).size, 'שבועות שהסתיימו במקום הראשון (כולל תיקו בראש)'],
  alone: ['לבד על הבחירה', (d) => d.filter((f) => f.alone).length, 'פעמים שאף אחד אחר לא בחר אותו כיוון'],
  alone_hits: ['לבד וצדק', (d) => d.filter((f) => f.alone && f.hit).length, 'לבד על הכיוון, והכיוון היה נכון'],
  goal_error: ['סטיית שערים', (d) => avg(d, 'goal_error'), 'מרחק ממוצע מהתוצאה, בשערים (נמוך = מדויק)'],
  avg_predicted_goals: ['שערים בניחוש', (d) => avg(d, 'predicted_goals'), 'ממוצע שערים בניחוש'],
  avg_goals: ['שערים בפועל', (d) => { const m = new Map(d.map((f) => [f.matchId, f])); return avg([...m.values()], 'goals'); }, 'ממוצע שערים למשחק בפועל'],
  avg_hours_before: ['שעות לפני המשחק', (d) => avg(d, 'bet_hours_before'), 'כמה שעות לפני הפתיחה נרשם ההימור בממוצע'],
  longest_hit_streak: ['רצף פגיעות', (d) => longest(d, (f) => f.hit), 'הרצף הארוך של כיוון נכון', true],
  longest_exact_streak: ['רצף בולים', (d) => longest(d, (f) => f.exact), 'הרצף הארוך של בולים', true],
  longest_miss_streak: ['רצף פספוסים', (d) => longest(d, (f) => !f.hit), 'הרצף הארוך של פספוסים', true],
  current_hit_streak: ['רצף פגיעות נוכחי', (d) => current(d, (f) => f.hit), 'רצף הפגיעות שנמשך עכשיו', true],
  current_miss_streak: ['רצף פספוסים נוכחי', (d) => current(d, (f) => !f.hit), 'רצף הפספוסים שנמשך עכשיו', true]
};
const FIELDS = {
  player: 'שחקן', league: 'ליגה', competition: 'תחרות', team: 'קבוצה', home_team: 'מארחת', away_team: 'אורחת', match: 'משחק', week: 'שבוע', month: 'חודש', season: 'עונה', date: 'תאריך', weekday: 'יום', hour: 'שעה',
  prediction: 'הימור', predicted_outcome: 'כיוון ההימור', picked: 'בחירה', predicted_goals: 'שערים בהימור', result: 'תוצאה', outcome: 'כיוון התוצאה', winner: 'מנצחת', goals: 'שערים', points: 'נקודות',
  exact: 'בול', hit: 'כיוון נכון', alone: 'לבד על הבחירה', boost: 'בוסט', excluded: 'הוחרג מהחודש', finished: 'הסתיים', has_bet: 'הימר', won_week: 'ניצח בשבוע', bet_hours_before: 'שעות לפני', goal_error: 'סטיית שערים'
};
const NUMERIC = new Set(['hour', 'predicted_goals', 'goals', 'points', 'bet_hours_before', 'goal_error']);
const BOOL = new Set(['exact', 'hit', 'alone', 'boost', 'excluded', 'finished', 'has_bet', 'won_week']);
const OPS = { eq: '=', ne: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤' };
const compare = (a, op, b) => (a == null ? false : op === 'gt' ? a > b : op === 'gte' ? a >= b : op === 'lt' ? a < b : op === 'lte' ? a <= b : op === 'ne' ? a !== b : a === b);

// ── שמות -> ערכים ────────────────────────────────────────────────
const someOf = (list, max = 25) => list.slice(0, max).join(', ') + (list.length > max ? '...' : '');
// שם אחד מתוך רשימה: התאמה מלאה, ואם אין - חלקית וחד-משמעית
function pickName(value, options, what) {
  const v = norm(value);
  const full = options.filter((o) => norm(o) === v);
  if (full.length) return full;
  const part = v ? options.filter((o) => norm(o).includes(v)) : [];
  if (part.length === 1) return part;
  if (part.length > 1) throw new Error(`"${value}" מתאים לכמה ${what}: ${someOf(part)}. צריך שם מלא`);
  throw new Error(`לא נמצא ${what} "${value}". יש: ${someOf(options)}`);
}
const splitList = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,|]/)).map((x) => String(x).trim()).filter(Boolean);
const distinct = (facts, k) => [...new Set(facts.flatMap((f) => (k === 'team' ? f.teams : [f[k]])).filter((x) => x != null))];

function resolver(facts, ctx = {}) {
  const lastWeek = (test) => { const l = facts.filter(test); return l.length ? l.reduce((a, b) => (b.weekAt > a.weekAt ? b : a)) : null; };
  const names = new Map();
  for (const f of facts) names.set(f.playerId, f.player);
  const player = (v) => {
    const ref = ctx.refs?.[String(v).trim()];
    if (ref) { if (!names.has(String(ref._id))) throw new Error(`ל-${ref.name} אין משחקים בליגה הזו`); return [String(ref._id)]; }
    const picked = pickName(v, [...new Set(names.values())], 'שחקנים');
    const ids = [...names].filter(([, n]) => picked.includes(n)).map(([i]) => i);
    if (ids.length > 1) throw new Error(`יש ${ids.length} שחקנים בשם "${picked[0]}". צריך את הכינוי U... מהרשימה`);
    return ids;
  };
  const RECENT = /^(last|latest|current|האחרון|אחרון|הנוכחי|this)$/i;
  return {
    player,
    // מחזיר בדיקה על שורה, או זורק הסבר למודל
    filter({ field, op = 'eq', value }) {
      if (!FIELDS[field]) throw new Error(`אין שדה "${field}". השדות: ${Object.keys(FIELDS).join(', ')}`);
      const ne = op === 'ne';
      const flip = (fn) => (ne ? (f) => !fn(f) : fn);
      if (BOOL.has(field)) { const want = !/^(false|0|no|לא)$/i.test(String(value)); return { test: flip((f) => !!f[field] === want), text: `${FIELDS[field]}: ${want !== ne ? 'כן' : 'לא'}` }; }
      const vals = splitList(value);
      if (!vals.length) throw new Error(`חסר ערך לסינון לפי ${field}`);
      const label = (list) => `${FIELDS[field]}${ne ? ' (חוץ מ)' : ''}: ${[...new Set(list)].join(', ')}`;
      if (NUMERIC.has(field)) {
        const n = vals.map(Number);
        if (n.some((x) => !Number.isFinite(x))) throw new Error(`${field} צריך מספר`);
        if (op === 'eq' || ne) return { test: flip((f) => n.includes(f[field])), text: label(vals) };
        return { test: (f) => compare(f[field], op, n[0]), text: `${FIELDS[field]} ${OPS[op] || op} ${n[0]}` };
      }
      if (field === 'date') {
        const bad = vals.find((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x));
        if (bad) throw new Error(`תאריך צריך להיות YYYY-MM-DD ולא "${bad}"`);
        if (op === 'eq' || ne) return { test: flip((f) => vals.includes(f.date)), text: label(vals) };
        return { test: (f) => compare(f.date, op, vals[0]), text: `תאריך ${OPS[op] || op} ${vals[0]}` };
      }
      if (!['eq', 'ne', 'in'].includes(op)) throw new Error(`${field} תומך רק ב-eq או ne`);
      if (field === 'player') { const ids = new Set(vals.flatMap(player)); return { test: flip((f) => ids.has(f.playerId)), text: label([...ids].map((i) => names.get(i))) }; }
      if (field === 'competition') {
        const { picked, missing } = pickCompetitions(vals, ctx.competitions || []);
        if (missing.length) throw new Error(`לא נמצאה תחרות: ${missing.join(', ')}. יש: ${someOf(distinct(facts, 'competition'))}`);
        const ids = new Set(picked.map((c) => String(c._id)));
        return { test: flip((f) => ids.has(f.competitionId)), text: label(picked.map((c) => c.name)) };
      }
      if (field === 'team') { const t = new Set(vals.flatMap((v) => pickName(v, distinct(facts, 'team'), 'קבוצות'))); return { test: flip((f) => f.teams.some((x) => t.has(x))), text: label(t) }; }
      if (field === 'week') {
        const ids = new Set(vals.flatMap((v) => {
          if (RECENT.test(v)) { const l = lastWeek((f) => f.finished); return l ? [l.weekId] : []; }
          const ref = ctx.weekRefs?.[v];
          if (ref) return [String(ref._id)];
          const all = new Map(facts.map((f) => [f.weekId, f]));
          const full = [...all.values()].filter((f) => norm(f.week) === norm(v) || norm(f.weekName) === norm(v));
          const hit = full.length ? full : [...all.values()].filter((f) => norm(f.week).includes(norm(v)));
          if (!hit.length) throw new Error(`לא נמצא שבוע "${v}". יש: ${someOf([...all.values()].reverse().map((f) => f.week))}`);
          if (hit.length > 1) throw new Error(`"${v}" מתאים לכמה שבועות: ${someOf(hit.map((f) => f.week))}. צריך שם מלא כולל החודש, או W...`);
          return hit.map((f) => f.weekId);
        }));
        const shown = facts.filter((f) => ids.has(f.weekId)).map((f) => f.week);
        return { test: flip((f) => ids.has(f.weekId)), text: label(shown.length ? shown : vals) };
      }
      if (field === 'month') {
        // חודש לפי השבוע (כמו בטבלה החודשית). שם או מספר בלי עונה = הפעם האחרונה
        const want = new Set(vals.map((v) => {
          if (RECENT.test(v)) { const l = lastWeek((f) => f.finished); return l ? l.month : ''; }
          const same = distinct(facts, 'month').find((m) => norm(m) === norm(v));
          if (same) return same;
          const n = Number(v) || MONTHS.findIndex((m) => m && norm(v).startsWith(m));
          const l = n > 0 ? lastWeek((f) => f.monthNum === n) : null;
          if (!l) throw new Error(`אין נתונים לחודש "${v}". יש: ${someOf(distinct(facts, 'month').reverse())}`);
          return l.month;
        }));
        return { test: flip((f) => want.has(f.month)), text: label(want) };
      }
      if (field === 'season') {
        const want = new Set(vals.map((v) => (RECENT.test(v) ? distinct(facts, 'season').sort().pop() : pickName(v, distinct(facts, 'season'), 'עונות')[0])));
        return { test: flip((f) => want.has(f.season)), text: label(want) };
      }
      if (field === 'prediction' || field === 'result') { const want = new Set(vals.map((v) => { const m = v.match(/(\d+)\D+(\d+)/); if (!m) throw new Error('תוצאה צריכה להיות כמו 2-1'); return `${m[1]} - ${m[2]}`; })); return { test: flip((f) => want.has(f[field])), text: label(want) }; }
      if (field === 'predicted_outcome' || field === 'outcome') { const want = new Set(vals.map((v) => OUTCOME[v] || pickName(v, Object.values(OUTCOME), 'כיוונים')[0])); return { test: flip((f) => want.has(f[field])), text: label(want) }; }
      const want = new Set(vals.flatMap((v) => pickName(v, distinct(facts, field), FIELDS[field])));
      return { test: flip((f) => want.has(f[field])), text: label(want) };
    }
  };
}

// ── השאילתה ──────────────────────────────────────────────────────
const LIST = ['date', 'player', 'match', 'prediction', 'result', 'points'];
const keyFor = { player: 'playerId', week: 'weekId', match: 'matchId' };
const cell = (f, k) => (k === 'team' ? f.match : BOOL.has(k) ? (f[k] ? 'כן' : 'לא') : f[k] ?? '');

/**
 * q: { filters, group_by, metrics, having, sort_by, sort_dir, limit, same_matches_as, common_to, list, include_bot }
 * ctx: { competitions, refs (U...), weekRefs (W...), leagueName }
 */
function runStats(facts, q = {}, ctx = {}) {
  try {
    const r = resolver(facts, ctx);
    const notes = [];
    const filters = (q.filters || []).map((f) => r.filter(f));
    let rows = facts.filter((f) => (q.include_bot || !f.bot || filters.some((x, i) => q.filters[i].field === 'player' && q.filters[i].op !== 'ne' && x.test(f))) && filters.every((x) => x.test(f)));
    const said = filters.map((f) => f.text);
    // אותם משחקים: רק משחקים שהסתיימו ושכל מי שצוין הימר עליהם
    const mustBet = [...splitList(q.same_matches_as), ...splitList(q.common_to)];
    if (mustBet.length) {
      const names = [];
      for (const v of new Set(mustBet)) {
        const [pid] = r.player(v);
        const own = new Set(facts.filter((f) => f.playerId === pid && f.has_bet && f.finished).map((f) => f.matchId));
        rows = rows.filter((f) => own.has(f.matchId));
        names.push(facts.find((f) => f.playerId === pid).player);
      }
      said.push(`רק משחקים שהימרו עליהם: ${names.join(' וגם ')}`);
    }
    const done = rows.filter((f) => f.has_bet && f.finished);
    const dates = done.map((f) => f.date).filter(Boolean).sort();
    const basis = {
      league: ctx.leagueName || '', matches: new Set(done.map((f) => f.matchId)).size, bets: done.length, players: uniq(done, 'playerId'),
      from: dates[0] || null, to: dates[dates.length - 1] || null, filters: said
    };
    const outDone = done.filter((f) => f.excluded);
    if (outDone.length) notes.push(`כולל הימורים של מי שהוחרג מהטבלה החודשית (${[...new Set(outDone.map((f) => f.player))].join(', ')}). בלי אלה: excluded=false`);
    if (!rows.length) return { basis, columns: [], rows: [], totalRows: 0, notes: ['אין שורות שמתאימות לסינון'] };
    const limit = Math.min(300, Math.max(1, Number(q.limit) || 100));
    const dir = q.sort_dir === 'asc' ? 1 : -1;
    const order = (get) => (a, b) => { const x = get(a); const y = get(b); if (x == null || y == null) return (x == null) - (y == null); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'he', { numeric: true })) * dir; };

    // רשימת הימורים, שורה לכל אחד
    if (q.list) {
      const cols = (q.columns || []).length ? q.columns : LIST;
      const bad = cols.find((c) => !FIELDS[c]);
      if (bad) throw new Error(`אין שדה "${bad}". השדות: ${Object.keys(FIELDS).join(', ')}`);
      // בלי בקשה מפורשת - רק מה שהימרו עליו
      let list = (q.filters || []).some((f) => f.field === 'has_bet') ? rows : rows.filter((f) => f.has_bet);
      const by = q.sort_by && FIELDS[q.sort_by] ? q.sort_by : null;
      list = by ? [...list].sort(order((f) => (by === 'date' ? f.at : by === 'week' ? f.weekAt : f[by]))) : [...list].reverse();
      return { basis, columns: cols.map((c) => FIELDS[c]), rows: list.slice(0, limit).map((f) => cols.map((c) => cell(f, c))), totalRows: list.length, truncated: list.length > limit, notes };
    }

    const groups = (q.group_by || []);
    const metrics = (q.metrics || []).length ? q.metrics : ['bets', 'points', 'exact', 'hit_rate'];
    for (const g of groups) if (!FIELDS[g]) throw new Error(`אין שדה "${g}". השדות: ${Object.keys(FIELDS).join(', ')}`);
    for (const m of metrics) if (!METRICS[m]) throw new Error(`אין מדד "${m}". המדדים: ${Object.keys(METRICS).join(', ')}`);
    const having = (q.having || []).map((h) => { if (!METRICS[h.metric]) throw new Error(`אין מדד "${h.metric}"`); if (!Number.isFinite(Number(h.value))) throw new Error('having צריך מספר'); return { ...h, value: Number(h.value) }; });
    const sortBy = q.sort_by && (METRICS[q.sort_by] || groups.includes(q.sort_by)) ? q.sort_by : metrics[0];
    const used = [...new Set([...metrics, ...having.map((h) => h.metric), ...(METRICS[sortBy] ? [sortBy] : [])])];
    if (used.some((m) => METRICS[m][3]) && !groups.includes('player') && uniq(rows, 'playerId') > 1) throw new Error('רצף הוא של שחקן אחד: צריך group_by player או סינון לשחקן');
    if (groups.includes('team')) notes.push('כל משחק נספר אצל שתי הקבוצות שלו');
    const buckets = new Map();
    for (const f of rows) {
      for (const t of (groups.includes('team') ? f.teams : [null])) {
        const k = groups.map((g) => (g === 'team' ? t : f[keyFor[g] || g])).join('¦');
        if (!buckets.has(k)) buckets.set(k, { labels: Object.fromEntries(groups.map((g) => [g, g === 'team' ? t : cell(f, g)])), at: f.at, weekAt: f.weekAt, all: [] });
        buckets.get(k).all.push(f);
      }
    }
    const evalAll = (all) => { const d = all.filter((f) => f.has_bet && f.finished); return Object.fromEntries(used.map((m) => [m, METRICS[m][1](d, all)])); };
    const seeEmpty = used.some((m) => ['missing', 'pending', 'matches'].includes(m));
    let list = [...buckets.values()].filter((b) => seeEmpty || b.all.some((f) => f.has_bet && f.finished)).map((b) => ({ ...b, v: evalAll(b.all) }));
    list = list.filter((b) => having.every((h) => compare(b.v[h.metric], h.op || 'gte', h.value)));
    const time = { week: 'weekAt', month: 'weekAt', season: 'weekAt', date: 'at', match: 'at' };
    // שוויון: יותר נקודות, ואז לפי השם - כדי שאותה שאלה תחזיר תמיד אותו סדר
    const main = order((b) => (METRICS[sortBy] ? b.v[sortBy] : time[sortBy] ? b[time[sortBy]] : b.labels[sortBy]));
    list.sort((a, b) => main(a, b) || (used.includes('exact') ? b.v.exact - a.v.exact : 0) || Object.values(a.labels).join().localeCompare(Object.values(b.labels).join(), 'he', { numeric: true }));
    const ties = METRICS[sortBy] && list.length > 1 && list[0].v[sortBy] === list[1].v[sortBy] ? list.filter((b) => b.v[sortBy] === list[0].v[sortBy]).length : 0;
    if (ties) notes.push(`${ties} שורות בתיקו בראש לפי ${METRICS[sortBy][0]}`);
    return {
      basis, columns: [...groups.map((g) => FIELDS[g]), ...metrics.map((m) => METRICS[m][0])], groupCount: groups.length,
      rows: list.slice(0, limit).map((b) => [...groups.map((g) => b.labels[g]), ...metrics.map((m) => b.v[m] ?? '')]),
      totalRows: list.length, truncated: list.length > limit,
      total: groups.length ? Object.fromEntries(metrics.filter((m) => !METRICS[m][3]).map((m) => [METRICS[m][0], evalAll(rows)[m]])) : undefined, notes
    };
  } catch (e) { return { error: e.message.slice(0, 900) }; }
}

const dm = (d) => (d ? d.split('-').reverse().slice(0, 2).map(Number).join('.') + `.${d.slice(2, 4)}` : '');
const n = (x, one, many) => (x === 1 ? one : `${x} ${many}`);
// "מבוסס על" - נכתב מהחישוב עצמו, ולא על ידי המודל
const basisText = (d) => {
  const b = d.basis;
  if (!b || !b.bets) return null;
  return [`${n(b.matches, 'משחק אחד', 'משחקים')} שהסתיימו`.replace('משחק אחד שהסתיימו', 'משחק אחד שהסתיים'), n(b.bets, 'הימור אחד', 'הימורים'), b.league, b.from && (b.from === b.to ? dm(b.from) : `${dm(b.from)} עד ${dm(b.to)}`), ...b.filters].filter(Boolean).join(' · ');
};
// הטבלה או הגרף, ישר מהתוצאה
function statsChart(d, args = {}) {
  if (!d || d.error || !d.rows.length || args.show === 'none') return null;
  const title = String(args.title || 'תשובה מהנתונים').slice(0, 100);
  const note = [basisText(d), d.truncated ? `מוצגות ${d.rows.length} שורות מתוך ${d.totalRows}` : null].filter(Boolean).join(' · ');
  if (['bar', 'hbar', 'line', 'pie'].includes(args.show) && d.groupCount === 1 && d.rows.length <= 60) {
    return { kind: args.show, title, note, labels: d.rows.map((r) => String(r[0])), series: d.columns.slice(1).map((name, i) => ({ name, values: d.rows.map((r) => Number(r[i + 1]) || 0) })) };
  }
  return { kind: 'table', title, note, columns: d.columns, rows: d.rows.map((r) => r.map(String)) };
}

// ── טעינה מהמסד ──────────────────────────────────────────────────
const cache = new Map();
async function loadFacts(leagueId) {
  const key = String(leagueId || 'all');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30000) return hit;
  const M = (x) => require(`../models/${x}`);
  const inLeague = leagueId ? { privateLeagueId: leagueId } : { privateLeagueId: { $ne: null } };
  const [weeks, users, memberships, competitions, leagues, exclusions] = await Promise.all([
    M('Week').find(inLeague, 'name month season createdAt privateLeagueId').lean(),
    M('User').find({}, 'name role').lean(),
    M('Membership').find(leagueId ? { privateLeagueId: leagueId } : {}, 'userId privateLeagueId active joinedAt removedAt').lean(),
    M('League').find({}, 'name scores365CompetitionId').lean(),
    M('PrivateLeague').find({}, 'name').lean(),
    M('MonthExclusion').find(leagueId ? { privateLeagueId: leagueId } : {}).lean()
  ]);
  const ids = weeks.map((w) => w._id);
  const matches = await M('Match').find({ weekId: { $in: ids } }, 'weekId leagueId team1 team2 fullDate result postponed').lean();
  const [bets, boosts] = await Promise.all([
    M('Bet').find({ matchId: { $in: matches.map((m) => m._id) } }, 'userId matchId prediction points createdAt').lean(),
    M('Boost').find({ weekId: { $in: ids } }, 'userId matchId').lean()
  ]);
  const out = { at: Date.now(), facts: buildFacts({ weeks, users, memberships, competitions, leagues, exclusions, matches, bets, boosts }), competitions, leagues };
  cache.set(key, out);
  if (cache.size > 6) cache.delete(cache.keys().next().value);
  return out;
}
async function stats(args, snap) {
  let leagueId = snap.leagueId; let leagueName = snap.leagueName;
  const want = String(args.league || '').trim();
  if (/^(all|הכל|כל הליגות)$/i.test(want)) { leagueId = null; leagueName = 'כל הליגות'; } else if (want && norm(want) !== norm(leagueName)) {
    const all = await require('../models/PrivateLeague').find({}, 'name').lean();
    try { const [name] = pickName(want, all.map((l) => l.name), 'ליגות'); leagueName = name; leagueId = String(all.find((l) => l.name === name)._id); } catch (e) { return { error: e.message }; }
  }
  const { facts, competitions } = await loadFacts(leagueId);
  return runStats(facts, args, { competitions, refs: snap.refs?.U, weekRefs: snap.refs?.W, leagueName });
}

const doc = (o, i) => Object.entries(o).map(([k, v]) => `${k} (${i == null ? v : v[i]})`).join(', ');
const FIELD_DOC = doc(FIELDS);
const METRIC_DOC = doc(METRICS, 2);

module.exports = { buildFacts, runStats, stats, statsChart, basisText, loadFacts, FIELDS, METRICS, FIELD_DOC, METRIC_DOC };
