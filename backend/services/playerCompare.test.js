const test = require('node:test');
const assert = require('node:assert');
const { pickCompetitions, buildComparison, findUser, comparePlayer, comparisonCharts } = require('./playerCompare');
const { withTotal } = require('./agentData');
const { chartOf } = require('./goliAgent');

const comps = [{ _id: 'c1', name: 'ליגת העל', scores365CompetitionId: 42 }, { _id: 'c2', name: 'גביע המדינה', scores365CompetitionId: 49 }, { _id: 'c3', name: 'ליגת העל הסקוטית' }];
const users = [{ _id: 'u1', name: 'עומר זגורי' }, { _id: 'u2', name: 'גיא' }, { _id: 'u3', name: 'רון' }, { _id: 'u4', name: 'בלי הימורים' }];
const match = (id, a, b, leagueId = 'c1') => ({ _id: id, team1: 'א', team2: 'ב', leagueId, result: a == null ? undefined : { team1Goals: a, team2Goals: b } });
const bet = (userId, matchId, a, b, points) => ({ userId, matchId, prediction: { team1Goals: a, team2Goals: b }, points });
const matches = [match('m1', 1, 0), match('m2', 2, 2), match('m3', null), match('m4', 0, 3)];
const bets = [
  bet('u1', 'm1', 1, 0, 3), bet('u1', 'm2', 0, 0, 1), bet('u1', 'm3', 1, 1, 0),
  bet('u2', 'm1', 2, 0, 1), bet('u2', 'm2', 2, 2, 3), bet('u2', 'm4', 0, 3, 3),
  bet('u3', 'm2', 2, 2, 3), bet('u3', 'm4', 0, 3, 3)
];

test('רק המשחקים שהשחקן הימר עליהם ושהסתיימו, וכמה חסר לכל אחד', () => {
  const r = buildComparison({ playerId: 'u1', users, matches, bets });
  assert.equal(r.total, 2); assert.equal(r.pending, 1);
  const by = Object.fromEntries(r.rows.map((x) => [x.name, x]));
  assert.deepEqual([by['עומר זגורי'].points, by['עומר זגורי'].exact, by['עומר זגורי'].missing], [4, 1, 0]);
  assert.deepEqual([by['גיא'].points, by['גיא'].bets, by['גיא'].missing], [4, 2, 0]); // m4 לא נספר
  assert.deepEqual([by['רון'].points, by['רון'].missing, by['רון'].playerPointsOnSameMatches], [3, 1, 1]);
  assert.ok(!by['בלי הימורים']);
});
test('הליגה הישראלית = ליגת העל בלבד', () => {
  assert.deepEqual(pickCompetitions(['הליגה הישראלית'], comps).picked.map((c) => c._id), ['c1']);
  assert.deepEqual(pickCompetitions(['ליגת העל', 'גביע המדינה'], comps).picked.map((c) => c._id), ['c1', 'c2']);
  assert.equal(pickCompetitions([], comps).picked.length, 3);
  assert.equal(pickCompetitions(['כדורסל'], comps).missing.length, 1);
});
test('זיהוי שחקן', () => {
  assert.equal(findUser('U7', { U7: users[1] }, users).user, users[1]);
  assert.equal(findUser('זגורי', {}, users).user, users[0]);
  assert.match(findUser('ו', {}, users).error, /לא נמצא/);
});
test('רשימה חלקית מסומנת', () => {
  assert.equal(withTotal({ rows: [1, 2], truncated: false }, 2).truncated, false);
  const p = withTotal({ rows: [1, 2], truncated: false }, 90);
  assert.equal(p.truncated, true); assert.match(p.warning, /2 שורות מתוך 90/);
});
test('מהמסד ועד הטבלה', async (t) => {
  const q = (v) => ({ lean: async () => v, distinct: async () => ['w1'] });
  const stub = (m, find) => t.mock.method(require(`../models/${m}`), 'find', find);
  t.mock.method(require('./leagueScope'), 'memberIds', async () => ['u1', 'u2', 'u3', 'u4']);
  stub('User', () => q(users)); stub('League', () => q(comps)); stub('Week', (f) => { assert.equal(f.privateLeagueId, 'L'); return q([]); });
  stub('Match', (f) => q(matches.filter((m) => f.leagueId.$in.includes(m.leagueId)))); stub('Bet', () => q(bets));
  const d = await comparePlayer({ player: 'עומר', competitions: ['הליגה הישראלית'] }, { leagueId: 'L', leagueName: 'חברים', refs: {} });
  assert.equal(d.matches, 2); assert.equal(d.competitions, 'ליגת העל'); assert.equal(d.playerMatches.length, 2);
  const charts = comparisonCharts(d).map(chartOf);
  assert.equal(charts.length, 2); assert.equal(charts[0].rows.length, 3); assert.ok(charts[1].rows[0][1].includes('1 - 0'));
  assert.match((await comparePlayer({ player: 'משה' }, { leagueId: 'L', leagueName: 'x', refs: {} })).error, /לא נמצא/);
});
