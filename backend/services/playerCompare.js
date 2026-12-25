// השוואת שחקן מול כל השאר, רק על המשחקים שהוא עצמו הימר עליהם (כלי של
// רובוגול: compare_player). הכל נספר כאן, על כל ההימורים במסד: כשהמודל ספר
// לבד מתוך רשימה חלקית, יצאו מספרים שגויים.

const played = (m) => m && m.result && m.result.team1Goals != null && m.result.team2Goals != null;
const round1 = (n) => Math.round(n * 10) / 10;
const norm = (s) => String(s || '').replace(/["'׳״`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const exactHit = (b, m) => b.prediction?.team1Goals === m.result.team1Goals && b.prediction?.team2Goals === m.result.team2Goals;

// "הליגה הישראלית" = ליגת העל בלבד (42 ב-365). גביע המדינה - רק כשמבקשים
const ISRAELI_LEAGUE = 42;
function pickCompetitions(wanted, all) {
  const list = (Array.isArray(wanted) ? wanted : wanted ? [wanted] : []).map(norm).filter(Boolean);
  if (!list.length) return { picked: all, missing: [] };
  const picked = new Set();
  const missing = [];
  for (const w of list) {
    let hits = [];
    if (/^(ה?ליגה ה?ישראלית|ליגת העל)$/.test(w)) hits = all.filter((c) => c.scores365CompetitionId === ISRAELI_LEAGUE);
    if (!hits.length) hits = all.filter((c) => norm(c.name) === w);
    if (!hits.length) hits = all.filter((c) => norm(c.name).includes(w));
    if (hits.length) hits.forEach((c) => picked.add(c)); else missing.push(w);
  }
  return { picked: [...picked], missing };
}

/**
 * matches - משחקים של הליגה הפרטית בתחרויות שנבחרו; bets - כל ההימורים עליהם;
 * users - [{ _id, name }] השחקנים להשוואה; playerId - השחקן שבודקים
 */
function buildComparison({ playerId, users, matches, bets }) {
  const pid = String(playerId);
  const byMatch = new Map(matches.map((m) => [String(m._id), m]));
  const byUser = new Map();
  for (const b of bets) {
    if (!byMatch.has(String(b.matchId))) continue;
    const u = String(b.userId);
    if (!byUser.has(u)) byUser.set(u, new Map());
    byUser.get(u).set(String(b.matchId), b);
  }
  const mine = byUser.get(pid) || new Map();
  const base = [...mine.keys()].filter((id) => played(byMatch.get(id)));
  const sum = (m, ids) => round1(ids.reduce((s, id) => s + (Number(m.get(id)?.points) || 0), 0));
  const rows = users.map((u) => {
    const own = byUser.get(String(u._id)) || new Map();
    const shared = base.filter((id) => own.has(id));
    return {
      name: u.name, isPlayer: String(u._id) === pid, bets: shared.length, missing: base.length - shared.length,
      points: sum(own, shared), exact: shared.filter((id) => exactHit(own.get(id), byMatch.get(id))).length,
      hits: shared.filter((id) => Number(own.get(id).points) > 0).length,
      playerPointsOnSameMatches: sum(mine, shared)
    };
  }).filter((r) => r.isPlayer || r.bets > 0)
    .sort((a, b) => b.points - a.points || b.exact - a.exact || a.missing - b.missing || a.name.localeCompare(b.name, 'he'));
  return { total: base.length, pending: mine.size - base.length, matchIds: base, rows };
}

const findUser = (value, refs, users) => {
  const v = String(value || '').trim();
  if (refs && refs[v]) return { user: refs[v] };
  const same = users.filter((u) => norm(u.name) === norm(v));
  const hits = same.length ? same : users.filter((u) => norm(v).length > 1 && norm(u.name).includes(norm(v)));
  if (hits.length === 1) return { user: hits[0] };
  return { error: hits.length ? `יש כמה שחקנים מתאימים: ${hits.map((u) => u.name).join(', ')}` : `לא נמצא שחקן בשם "${v}"` };
};

async function comparePlayer(args, { leagueId, leagueName, refs }) {
  const [User, Week, Match, Bet, League, scope] = [require('../models/User'), require('../models/Week'), require('../models/Match'), require('../models/Bet'), require('../models/League'), require('./leagueScope')];
  const members = await scope.memberIds(leagueId);
  const users = await User.find({ _id: { $in: members }, role: 'player' }, 'name').lean();
  const { user, error } = findUser(args.player, refs, users);
  if (error) return { error };
  if (!users.some((u) => String(u._id) === String(user._id))) return { error: `${user.name} לא בליגה "${leagueName}"` };
  const comps = await League.find({}, 'name scores365CompetitionId').lean();
  const { picked, missing } = pickCompetitions(args.competitions, comps);
  if (missing.length) return { error: `לא נמצאה תחרות: ${missing.join(', ')}. התחרויות: ${comps.map((c) => c.name).join(', ')}` };
  const weekIds = await Week.find({ privateLeagueId: leagueId }).distinct('_id');
  const matches = await Match.find({ weekId: { $in: weekIds }, leagueId: { $in: picked.map((c) => c._id) } }, 'team1 team2 date fullDate result leagueId').lean();
  const bets = await Bet.find({ matchId: { $in: matches.map((m) => m._id) }, userId: { $in: users.map((u) => u._id) } }, 'userId matchId prediction points').lean();
  const r = buildComparison({ playerId: user._id, users, matches, bets });
  const compName = new Map(comps.map((c) => [String(c._id), c.name]));
  const ids = new Set(r.matchIds);
  const mine = new Map(bets.filter((b) => String(b.userId) === String(user._id)).map((b) => [String(b.matchId), b]));
  const list = matches.filter((m) => ids.has(String(m._id)))
    .sort((a, b) => new Date(a.fullDate || 0) - new Date(b.fullDate || 0))
    .map((m) => {
      const b = mine.get(String(m._id));
      return { date: m.date, match: `${m.team1} ${m.result.team1Goals} - ${m.result.team2Goals} ${m.team2}`, competition: compName.get(String(m.leagueId)) || '', bet: `${b.prediction.team1Goals} - ${b.prediction.team2Goals}`, points: Number(b.points) || 0 };
    });
  const scopeText = args.competitions && args.competitions.length ? picked.map((c) => c.name).join(', ') : 'כל התחרויות';
  return { player: user.name, league: leagueName, competitions: scopeText, matches: r.total, notFinishedYet: r.pending, rows: r.rows, playerMatches: list };
}

// הטבלה נבנית מהתוצאה עצמה, ולא ממה שהמודל כתב
function comparisonCharts(d) {
  if (!d || d.error || !d.matches) return [];
  return [
    { kind: 'table', title: `${d.player} מול כולם · ${d.competitions} · ${d.matches} משחקים`, columns: ['שחקן', 'נקודות', 'בול', 'הימורים', 'חסרים', `${d.player} באותם משחקים`],
      rows: d.rows.map((r) => [r.isPlayer ? `⭐ ${r.name}` : r.name, r.points, r.exact, `${r.bets}/${d.matches}`, r.missing, r.playerPointsOnSameMatches]) },
    { kind: 'table', title: `המשחקים שנספרו · ההימורים של ${d.player}`, columns: ['תאריך', 'משחק ותוצאה', 'תחרות', 'הימור', 'נקודות'],
      rows: d.playerMatches.map((m) => [m.date, m.match, m.competition, m.bet, m.points]) }
  ];
}

module.exports = { pickCompetitions, buildComparison, findUser, comparePlayer, comparisonCharts };
