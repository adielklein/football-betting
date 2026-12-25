// כללי ליגה מיוחדים: בוסט ובול במשחק שערים (services/leagueRules.js + calculateBetPoints)
const test = require('node:test');
const assert = require('node:assert');
const { calculateBetPoints } = require('./scoring');
const { normalize, merge, effective, markBoosts, keyOf } = require('./leagueRules');

const s = (a, b) => ({ team1Goals: a, team2Goals: b });
const ODDS = { homeWin: 1.5, draw: 3.9, awayWin: 6.2 };
const BOTH = { boost: { multiplier: 2 }, bigExact: { minGoals: 5, points: 4 } };

test('בלי כללים - הניקוד הרגיל', () => {
  assert.strictEqual(calculateBetPoints(s(3, 2), s(3, 2), null), 3);
  assert.strictEqual(calculateBetPoints(s(3, 2), s(3, 2), null, { rules: null, boost: true }), 3);
});

test('בול במשחק עם X שערים ומעלה שווה 4', () => {
  assert.strictEqual(calculateBetPoints(s(3, 2), s(3, 2), null, { rules: BOTH }), 4);
  assert.strictEqual(calculateBetPoints(s(4, 1), s(4, 1), null, { rules: BOTH }), 4);
  assert.strictEqual(calculateBetPoints(s(2, 2), s(2, 2), null, { rules: BOTH }), 3); // 4 שערים
  assert.strictEqual(calculateBetPoints(s(4, 0), s(3, 2), null, { rules: BOTH }), 1); // כיוון בלבד
});

test('בול שערים לא חל בליגה עם יחסים', () => {
  assert.strictEqual(calculateBetPoints(s(3, 2), s(3, 2), ODDS, { rules: BOTH }), 1);
});

test('בוסט מכפיל, גם יחד עם בול שערים וגם עם יחסים', () => {
  assert.strictEqual(calculateBetPoints(s(3, 2), s(3, 2), null, { rules: BOTH, boost: true }), 8);
  assert.strictEqual(calculateBetPoints(s(1, 0), s(2, 0), null, { rules: BOTH, boost: true }), 2);
  assert.strictEqual(calculateBetPoints(s(0, 1), s(2, 0), null, { rules: BOTH, boost: true }), 0);
  assert.strictEqual(calculateBetPoints(s(1, 1), s(1, 1), ODDS, { rules: BOTH, boost: true }), 5.2); // 2.6 × 2
  assert.strictEqual(calculateBetPoints(s(1, 0), s(1, 0), null, { rules: { boost: { multiplier: 3 }, bigExact: null }, boost: true }), 9);
});

test('בוסט כבוי בליגה - ההימור המסומן לא מוכפל', () => {
  assert.strictEqual(calculateBetPoints(s(1, 0), s(1, 0), null, { rules: { boost: null, bigExact: { minGoals: 5, points: 4 } }, boost: true }), 3);
});

test('normalize: ברירות מחדל (כבוי) וגבולות', () => {
  assert.deepStrictEqual(normalize({}), { boost: { enabled: false, multiplier: 2 }, bigExact: { enabled: false, minGoals: 5, points: 4 }, contrarian: { enabled: false, points: 1 }, extraTime: { enabled: false, points: 1 } });
  assert.strictEqual(normalize({ contrarian: { enabled: true, points: 9 } }).contrarian.points, 3);
  const n = normalize({ boost: { enabled: true, multiplier: 9 }, bigExact: { enabled: true, minGoals: 0, points: 50 } });
  assert.strictEqual(n.boost.multiplier, 3);
  assert.strictEqual(n.bigExact.minGoals, 2);
  assert.strictEqual(n.bigExact.points, 10);
});

test('merge: מעדכן רק מה שנשלח', () => {
  const saved = { boost: { enabled: true, multiplier: 3 }, bigExact: { enabled: false, minGoals: 6, points: 4 } };
  const m = merge(saved, { bigExact: { enabled: true } });
  assert.strictEqual(m.boost.multiplier, 3);
  assert.strictEqual(m.bigExact.enabled, true);
  assert.strictEqual(m.bigExact.minGoals, 6);
});

test('effective: כלל שהודלק חל מיד; הכל כבוי = null', () => {
  assert.deepStrictEqual(effective({ boost: { enabled: true, multiplier: 2 }, bigExact: { enabled: true, minGoals: 5, points: 4 } }), { ...BOTH, contrarian: null, extraTime: null });
  assert.deepStrictEqual(effective({ boost: { enabled: true } }), { boost: { multiplier: 2 }, bigExact: null, contrarian: null, extraTime: null });
  assert.deepStrictEqual(effective({ contrarian: { enabled: true } }), { boost: null, bigExact: null, contrarian: { points: 1 }, extraTime: null });
  assert.strictEqual(effective({}), null);
  assert.strictEqual(effective(null), null);
});

test('markBoosts: מסמן רק את ההימור של המשחק שנבחר', () => {
  const bets = [{ userId: 'u1', matchId: 'm1' }, { userId: 'u1', matchId: 'm2' }, { userId: { _id: 'u2' }, matchId: { _id: 'm1' } }];
  const out = markBoosts(bets, new Set(['u1:m2', 'u2:m1']));
  assert.deepStrictEqual(out.map((b) => !!b.boost), [false, true, true]);
  assert.strictEqual(keyOf(bets[2]), 'u2:m1');
});
