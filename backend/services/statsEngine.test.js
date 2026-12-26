const test = require('node:test');
const assert = require('node:assert');
const { buildFacts, runStats, statsChart, basisText, METRICS, FIELDS } = require('./statsEngine');
const { unsupported } = require('./numberCheck');
const { chartOf, toolsFor, SYSTEM } = require('./goliAgent');

const L = 'l1';
const users = [['u1', 'דני'], ['u2', 'רון'], ['u3', 'נועה'], ['ad', 'מנהל', 'admin'], ['bt', 'McCannkey', 'bot']].map(([_id, name, role = 'player']) => ({ _id, name, role }));
const joined = new Date('2026-06-01');
const memberships = ['u1', 'u2', 'u3'].map((userId) => ({ userId, privateLeagueId: L, active: true, joinedAt: joined }));
const weeks = [
  { _id: 'w1', name: 'סופ"ש 1', month: 10, season: '2026-27', privateLeagueId: L, createdAt: new Date('2026-10-01') },
  { _id: 'w2', name: 'סופ"ש 2', month: 11, season: '2026-27', privateLeagueId: L, createdAt: new Date('2026-11-01') }
];
const competitions = [{ _id: 'c1', name: 'ליגת העל', scores365CompetitionId: 42 }, { _id: 'c2', name: 'פרמייר ליג' }];
const M = (_id, weekId, leagueId, team1, team2, day, a, b) => ({ _id, weekId, leagueId, team1, team2, fullDate: new Date(day + 'T18:00:00Z'), result: a == null ? undefined : { team1Goals: a, team2Goals: b } });
const matches = [
  M('m1', 'w1', 'c1', 'מכבי', 'הפועל', '2026-10-03', 2, 1),
  M('m2', 'w1', 'c2', 'ארסנל', 'צלסי', '2026-10-04', 1, 1),
  M('m3', 'w2', 'c2', 'ליברפול', 'ארסנל', '2026-11-07', 0, 2),
  M('m4', 'w2', 'c1', 'הפועל', 'בית"ר', '2026-11-08', null)
];
const B = (userId, matchId, a, b, points = 0) => ({ userId, matchId, points, prediction: { team1Goals: a, team2Goals: b }, createdAt: new Date('2026-10-01') });
const bets = [
  B('u1', 'm1', 2, 1, 3), B('u1', 'm2', 1, 0, 0), B('u1', 'm3', 0, 1, 1), B('u1', 'm4', 1, 0),
  B('u2', 'm1', 0, 1, 0), B('u2', 'm3', 0, 2, 3),
  B('u3', 'm1', 1, 0, 1), B('u3', 'm2', 1, 1, 3), B('u3', 'm3', 1, 0, 0),
  B('ad', 'm1', 2, 1, 3), B('bt', 'm1', 2, 1, 3)
];
const data = { users, memberships, weeks, matches, bets, competitions, leagues: [{ _id: L, name: 'חברים' }], boosts: [{ userId: 'u1', matchId: 'm1' }], exclusions: [] };
const facts = buildFacts(data);
const ctx = { competitions, refs: { U1: users[0] }, weekRefs: { W1: weeks[1] }, leagueName: 'חברים' };
const run = (q) => { const r = runStats(facts, q, ctx); assert.ok(!r.error, r.error); return r; };
const F = (field, value, op) => ({ field, value, op });

test('טבלה: נקודות, בולים וחסרים, בלי מנהל ובלי בוט', () => {
  assert.deepEqual(run({ group_by: ['player'], metrics: ['points', 'exact', 'bets', 'missing', 'pending'] }).rows,
    [['דני', 4, 1, 3, 0, 1], ['נועה', 4, 1, 3, 0, 0], ['רון', 3, 1, 2, 1, 0]]);
  assert.match(run({ group_by: ['player'], metrics: ['points'] }).notes.join(), /2 שורות בתיקו/);
});
test('קבוצה: בבית ובחוץ, ומשחק נספר לשתיהן', () => {
  assert.deepEqual(run({ filters: [F('team', 'ארסנל')], group_by: ['player'], metrics: ['points'] }).rows, [['נועה', 3], ['רון', 3], ['דני', 1]]);
  assert.equal(run({ group_by: ['team'], metrics: ['bets'] }).rows.find((r) => r[0] === 'ארסנל')[1], 5);
});
test('תחרות, חודש, שבוע אחרון, תאריך ו-ne', () => {
  assert.deepEqual(run({ filters: [F('competition', 'הליגה הישראלית')], metrics: ['bets', 'points'] }).rows, [[3, 4]]);
  assert.deepEqual(run({ filters: [F('month', 'אוקטובר')], metrics: ['bets'] }).rows, [[5]]);
  assert.deepEqual(run({ filters: [F('week', 'last')], metrics: ['bets'] }).rows, [[3]]);
  assert.deepEqual(run({ filters: [F('week', 'W1')], metrics: ['bets'] }).rows, [[3]]);
  assert.deepEqual(run({ filters: [F('date', '2026-10-04', 'gte')], metrics: ['bets'] }).rows, [[5]]);
  assert.deepEqual(run({ filters: [F('player', 'U1', 'ne')], metrics: ['bets'] }).rows, [[5]]);
});
test('אותם משחקים וראש בראש', () => {
  assert.deepEqual(run({ same_matches_as: 'רון', group_by: ['player'], metrics: ['points', 'missing'] }).rows, [['דני', 4, 0], ['רון', 3, 0], ['נועה', 1, 0]]);
  assert.deepEqual(run({ filters: [F('player', 'רון,נועה')], common_to: ['רון', 'נועה'], group_by: ['player'], metrics: ['points', 'bets'] }).rows, [['רון', 3, 2], ['נועה', 1, 2]]);
});
test('הימור מסוים, כיוון, בוסט ולבד על הבחירה', () => {
  assert.deepEqual(run({ filters: [F('prediction', '2-1')], metrics: ['bets', 'exact'] }).rows, [[1, 1]]);
  assert.deepEqual(run({ filters: [F('boost', 'true')], metrics: ['points'] }).rows, [[3]]);
  assert.deepEqual(run({ filters: [F('player', 'רון')], metrics: ['alone', 'alone_hits'] }).rows, [[1, 0]]);
  assert.deepEqual(run({ filters: [F('predicted_outcome', 'draw')], metrics: ['hits'] }).rows, [[1]]);
});
test('אחוזים, רצפים, מקום ראשון ו-having', () => {
  assert.deepEqual(run({ filters: [F('player', 'דני')], metrics: ['hit_rate', 'longest_hit_streak', 'current_hit_streak'] }).rows, [[66.7, 1, 1]]);
  assert.deepEqual(run({ group_by: ['player'], metrics: ['weeks_won'] }).rows[0], ['נועה', 1]);
  assert.deepEqual(run({ group_by: ['player'], metrics: ['bets'], having: [{ metric: 'bets', op: 'gte', value: 3 }] }).totalRows, 2);
  assert.match(runStats(facts, { metrics: ['longest_hit_streak'] }, ctx).error, /שחקן אחד/);
});
test('רשימה, קיצוץ מסומן, גרף ומקור', () => {
  const r = run({ list: true, filters: [F('match', 'ליברפול')], limit: 2 });
  assert.equal(r.totalRows, 3); assert.equal(r.truncated, true); assert.equal(r.rows.length, 2);
  assert.match(statsChart(r, { title: 'x' }).note, /2 שורות מתוך 3/);
  const g = run({ filters: [F('player', 'דני')], group_by: ['month'], sort_by: 'month', sort_dir: 'asc', metrics: ['points'] });
  assert.deepEqual(chartOf(statsChart(g, { show: 'line', title: 'x' })).labels, ['אוקטובר 2026-27', 'נובמבר 2026-27']);
  assert.match(basisText(g), /^3 משחקים שהסתיימו · 3 הימורים · חברים · 3\.10\.26 עד 7\.11\.26 · שחקן: דני$/);
});
test('שגיאות מסבירות ולא מנחשות', () => {
  for (const [q, re] of [[{ filters: [F('player', 'משה')] }, /לא נמצא/], [{ filters: [F('foo', '1')] }, /אין שדה/], [{ metrics: ['zzz'] }, /אין מדד/], [{ filters: [F('week', 'סופ"ש')] }, /כמה שבועות/], [{ filters: [F('date', '3.10')] }, /YYYY/]]) assert.match(runStats(facts, q, ctx).error, re);
});
test('כל שדה וכל מדד רצים', () => {
  for (const g of Object.keys(FIELDS)) run({ group_by: ['player', g], metrics: Object.keys(METRICS) });
  run({ list: true, columns: Object.keys(FIELDS) });
});
test('מי שהצטרף מאוחר או הוחרג לא "חסר"', () => {
  const late = buildFacts({ ...data, users: [...users, { _id: 'u4', name: 'חדש', role: 'player' }], memberships: [...memberships, { userId: 'u4', privateLeagueId: L, active: true, joinedAt: new Date('2026-11-01') }] });
  assert.equal(runStats(late, { filters: [F('player', 'חדש')], metrics: ['missing'] }, ctx).rows[0][0], 1);
  const ex = buildFacts({ ...data, exclusions: [{ userId: 'u2', privateLeagueId: L, month: 10, season: '2026-27' }] });
  assert.equal(runStats(ex, { filters: [F('player', 'רון')], metrics: ['missing'] }, ctx).rows[0][0], 0);
});
test('מול חישוב נפרד על נתונים אקראיים', () => {
  let s = 7; const rnd = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
  const ms = Array.from({ length: 200 }, (_, i) => M('x' + i, i < 100 ? 'w1' : 'w2', i % 3 ? 'c1' : 'c2', 'ק' + rnd(8), 'ר' + rnd(8), '2026-10-05', rnd(4), rnd(4)));
  const bs = []; for (const m of ms) for (const u of ['u1', 'u2', 'u3']) if (rnd(4)) { const a = rnd(4); const b = rnd(4); const r = m.result; bs.push(B(u, m._id, a, b, a === r.team1Goals && b === r.team2Goals ? 3 : Math.sign(a - b) === Math.sign(r.team1Goals - r.team2Goals) ? 1 : 0)); }
  const got = runStats(buildFacts({ ...data, matches: ms, bets: bs }), { same_matches_as: 'דני', filters: [F('competition', 'ליגת העל')], group_by: ['player'], metrics: ['points', 'exact', 'hits', 'bets', 'missing'] }, ctx);
  const il = new Set(ms.filter((m) => m.leagueId === 'c1').map((m) => m._id)); const base = bs.filter((b) => b.userId === 'u1' && il.has(b.matchId)).map((b) => b.matchId);
  for (const [name, p, e, h, n, miss] of got.rows) { const mine = bs.filter((b) => b.userId === users.find((u) => u.name === name)._id && base.includes(b.matchId)); assert.deepEqual([p, e, h, n, miss], [mine.reduce((t, b) => t + b.points, 0), mine.filter((b) => b.points === 3).length, mine.filter((b) => b.points).length, mine.length, base.length - mine.length]); }
  assert.equal(got.rows.length, 3);
});
test('מספרים בתשובה מול הנתונים', () => {
  const src = [{ rows: [['דני', 13, 66.7]] }];
  assert.deepEqual(unsupported('דני עם 13 נקודות (66.7%, כלומר 67%) מ-3.10.26 בשעה 20:30', src), []);
  assert.deepEqual(unsupported('דני עם 14 נקודות', src), [14]);
});
test('הכלי זמין רק למנהל הראשי', () => {
  assert.ok(toolsFor('admin').some((t) => t.name === 'stats')); assert.ok(!toolsFor('manager').some((t) => t.name === 'stats'));
  void SYSTEM;
});
