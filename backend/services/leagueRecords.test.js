const test = require('node:test');
const assert = require('node:assert');
const { computeRecords, recordsText } = require('./leagueRecords');

const weeks = [
  { _id: 'w1', name: 'מחזור 1', season: '2025/26' },
  { _id: 'w2', name: 'מחזור 2', season: '2025/26' },
  { _id: 'w3', name: 'מחזור 3', season: '2025/26' }
];
const names = new Map([['a', 'גיא'], ['b', 'דני']]);
const rows = [
  { userId: 'a', weekId: 'w1', exact: 3, points: 9, bets: 8 },
  { userId: 'b', weekId: 'w1', exact: 4, points: 11, bets: 8 },
  { userId: 'a', weekId: 'w3', exact: 5, points: 17, bets: 8 },
  { userId: 'b', weekId: 'w3', exact: 1, points: 4, bets: 8 },
  { userId: 'admin', weekId: 'w3', exact: 7, points: 30, bets: 8 }
];

test('השיא בבולים, התפלגות ושבוע אחרון - בלי מי שלא נספר', () => {
  const rec = computeRecords(rows, weeks, names);
  assert.strictEqual(rec.weeksPlayed, 2);
  assert.deepStrictEqual(rec.topExact.map((r) => [r.userId, r.exact]), [['a', 5], ['b', 4], ['a', 3], ['b', 1]]);
  assert.deepStrictEqual(rec.dist, [[5, 1], [4, 1], [3, 1]]);
  assert.strictEqual(rec.last.week._id, 'w3');
  const a = rec.players.find((p) => p.userId === 'a');
  assert.strictEqual(a.exact, 8);
  assert.strictEqual(a.best.exact, 5);
});

test('טקסט לסוכן', () => {
  const text = recordsText(computeRecords(rows, weeks, names), names);
  assert.match(text, /גיא 5 ב"מחזור 3"/);
  assert.match(text, /5 בולים - פעם אחת/);
  assert.doesNotMatch(text, /admin|30/);
});

test('בלי נתונים', () => {
  assert.strictEqual(computeRecords([], weeks, names), null);
  assert.match(recordsText(null, names), /אין עדיין/);
});
