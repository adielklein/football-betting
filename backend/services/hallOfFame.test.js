const test = require('node:test');
const assert = require('node:assert');
const { buildHall } = require('./hallOfFame');

const wk = (id, season, month, created, extra = {}) => ({ _id: id, name: `שבוע ${id}`, season, month, createdAt: new Date(created), active: true, ...extra });
const sc = (userId, weekId, weeklyScore) => ({ userId, weekId, weeklyScore });
const players = new Set(['a', 'b', 'c']);

test('אלופי חודש ועונה, החודש הנוכחי עוד רץ', () => {
  const weeks = [wk('w1', '2025-26', 5, '2026-05-01'), wk('w2', '2026-27', 11, '2026-11-01'), wk('w3', '2026-27', 12, '2026-12-01')];
  const scores = [sc('a', 'w1', 10), sc('b', 'w1', 7), sc('b', 'w2', 9), sc('c', 'w2', 4), sc('c', 'w3', 5), sc('admin', 'w3', 50)];
  const h = buildHall({ weeks, scores, players });
  assert.deepStrictEqual(h.current, { season: '2026-27', month: 12 });
  assert.deepStrictEqual(h.months.map((m) => [m.month, m.winners[0], m.current]), [[12, 'c', true], [11, 'b', false], [5, 'a', false]]);
  const s = h.seasons.find((x) => x.season === '2025-26');
  assert.deepStrictEqual(s.winners, ['a']);
  assert.strictEqual(s.gap, 3);
  // תארים: רק מה שהוכרע
  const t = Object.fromEntries(h.titles.map((x) => [x.userId, x]));
  assert.strictEqual(t.a.seasons, 1);
  assert.strictEqual(t.b.months, 1);
  assert.strictEqual(t.c, undefined);
});

test('מוחרג מחודש לא נספר, תיקו = שני אלופים', () => {
  const weeks = [wk('w1', '2026-27', 9, '2026-09-01'), wk('w2', '2026-27', 10, '2026-10-01')];
  const scores = [sc('a', 'w1', 10), sc('b', 'w1', 6), sc('c', 'w1', 6)];
  const h = buildHall({ weeks, scores, players, exclusions: [{ userId: 'a', season: '2026-27', month: 9 }] });
  assert.deepStrictEqual(h.months[0].winners.sort(), ['b', 'c']);
  assert.strictEqual(h.months[0].gap, null);
});

test('שיאים: שבוע, בולים, רצף, הבול הכי שווה', () => {
  const weeks = [wk('w1', '2026-27', 9, '2026-09-01'), wk('w2', '2026-27', 10, '2026-10-01')];
  const m = (h, a, d) => ({ team1: 'X', team2: 'Y', result: { team1Goals: h, team2Goals: a }, fullDate: new Date(d) });
  const bet = (userId, weekId, p1, p2, match, points) => ({ userId, weekId, prediction: { team1Goals: p1, team2Goals: p2 }, points, match });
  const bets = [
    bet('a', 'w1', 1, 0, m(1, 0, '2026-09-02'), 3),
    bet('a', 'w1', 2, 2, m(2, 2, '2026-09-03'), 4.2),
    bet('a', 'w1', 2, 0, m(3, 1, '2026-09-04'), 1),
    bet('b', 'w1', 0, 1, m(1, 0, '2026-09-02'), 0)
  ];
  const h = buildHall({ weeks, scores: [sc('a', 'w1', 8.2), sc('b', 'w2', 3)], players, bets });
  const r = Object.fromEntries(h.records.map((x) => [x.key, x]));
  assert.strictEqual(r.weekPoints.value, 8.2);
  assert.strictEqual(r.weekExact.value, 2);
  assert.strictEqual(r.hitStreak.value, 3);
  assert.strictEqual(r.exactStreak.value, 2);
  assert.strictEqual(r.bestExact.value, 4.2);
  assert.strictEqual(r.monthPoints.value, 8.2);
});

test('בלי שבועות פעילים - null', () => {
  assert.strictEqual(buildHall({ weeks: [], players }), null);
});
