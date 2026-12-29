const test = require('node:test');
const assert = require('node:assert');
const { buildMonthRace } = require('./monthRace');

const NOW = Date.parse('2027-01-01T10:00:00Z');
const g = (id, day, r, extra = {}) => ({ _id: id, weekId: 'w1', team1: 'א', team2: 'ב', fullDate: `2026-12-${day}T18:00:00Z`, result: r && { team1Goals: r[0], team2Goals: r[1] }, ...extra });
const bet = (userId, matchId, p, points, weekId = 'w1') => ({ userId, matchId, weekId, prediction: { team1Goals: p[0], team2Goals: p[1] }, points });
const base = {
  now: NOW,
  weeks: [{ _id: 'w1', active: true }, { _id: 'w2', active: false }],
  users: [{ _id: 'b', name: 'בני', role: 'player' }, { _id: 'a', name: 'אבי', role: 'player', avatar: 'lion' }, { _id: 'bot', name: 'M', role: 'bot' }, { _id: 'adm', name: 'מ', role: 'admin' }, { _id: 'out', name: 'לא משתתף', role: 'player' }, { _id: 'z', name: 'בלי הימורים', role: 'player' }],
  matches: [g('m2', '20', [1, 1]), g('m1', '05', [2, 0]), g('off', '06', [1, 0], { weekId: 'w2' })],
  bets: [bet('a', 'm1', [2, 0], 3), bet('b', 'm1', [1, 0], 1), bet('b', 'm2', [1, 1], 3.4), bet('bot', 'm1', [2, 0], 3), bet('out', 'm1', [2, 0], 3), bet('a', 'off', [1, 0], 3, 'w2')],
  excludedIds: ['out']
};

test('לפי סדר המשחקים, בלי מנהל, בוט, מי שלא משתתף ושבוע כבוי', () => {
  const r = buildMonthRace(base);
  assert.deepEqual(r.players.map((p) => p.name), ['אבי', 'בני']);
  assert.deepEqual(r.games.map((x) => [x.s1, x.s2, x.pts, x.exact]), [[2, 0, [[0, 3], [1, 1]], [0]], [1, 1, [[1, 3.4]], [1]]]);
  assert.equal(r.complete, true);
});

test('שחקן בלי הימורים שמופיע בטבלה החודשית נמצא במרוץ', () => {
  const r = buildMonthRace({ ...base, scores: [{ userId: 'z', weekId: 'w1', weeklyScore: 0 }] });
  assert.ok(r.players.some((p) => p.id === 'z'));
});

test('החודש לא נגמר כל עוד יש משחק שמחכה לתוצאה, ומשחק שנדחה לא תוקע', () => {
  const next = { _id: 'n', weekId: 'w1', fullDate: '2027-01-01T18:00:00Z' };
  assert.equal(buildMonthRace({ ...base, matches: [...base.matches, next] }).complete, false);
  assert.equal(buildMonthRace({ ...base, matches: [...base.matches, { ...next, postponed: true }] }).complete, true);
  assert.equal(buildMonthRace({ ...base, matches: [...base.matches, { ...next, fullDate: '2026-12-28T18:00:00Z' }] }).complete, true);
});

test('אין תוצאות או אין שחקנים - אין מרוץ', () => {
  assert.equal(buildMonthRace({ ...base, matches: [] }), null);
  assert.equal(buildMonthRace({ ...base, bets: [] }), null);
});
