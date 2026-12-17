// כללי ליגה מיוחדים: בוסט ובול במשחק שערים (services/leagueRules.js + calculateBetPoints)
const test = require('node:test');
const assert = require('node:assert');
const { calculateBetPoints } = require('./scoring');
const { normalize, merge, weekYm, effective, nextMonth } = require('./leagueRules');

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

test('normalize: ברירות מחדל וגבולות', () => {
  assert.deepStrictEqual(normalize({}), { boost: { enabled: false, multiplier: 2 }, bigExact: { enabled: false, minGoals: 5, points: 4 }, from: null });
  const n = normalize({ boost: { enabled: true, multiplier: 9 }, bigExact: { enabled: true, minGoals: 0, points: 50 }, from: '2027-13' });
  assert.strictEqual(n.boost.multiplier, 3);
  assert.strictEqual(n.bigExact.minGoals, 2);
  assert.strictEqual(n.bigExact.points, 10);
  assert.strictEqual(n.from, null);
});

test('merge: מעדכן רק מה שנשלח', () => {
  const saved = { boost: { enabled: true, multiplier: 3 }, bigExact: { enabled: false, minGoals: 6, points: 4 }, from: '2027-01' };
  const m = merge(saved, { bigExact: { enabled: true } });
  assert.strictEqual(m.boost.multiplier, 3);
  assert.strictEqual(m.bigExact.enabled, true);
  assert.strictEqual(m.bigExact.minGoals, 6);
  assert.strictEqual(m.from, '2027-01');
});

test('weekYm: השנה לפי העונה', () => {
  assert.strictEqual(weekYm({ month: 12, season: '2026-27' }), '2026-12');
  assert.strictEqual(weekYm({ month: 1, season: '2026-27' }), '2027-01');
  assert.strictEqual(weekYm({ month: 8, season: '2026-27' }), '2026-08');
});

test('effective: רק מהחודש שנבחר והלאה', () => {
  const rules = { boost: { enabled: true, multiplier: 2 }, bigExact: { enabled: true, minGoals: 5, points: 4 }, from: '2027-01' };
  assert.strictEqual(effective(rules, { month: 12, season: '2026-27' }), null);
  assert.deepStrictEqual(effective(rules, { month: 1, season: '2026-27' }), BOTH);
  assert.deepStrictEqual(effective(rules, { month: 3, season: '2026-27' }), BOTH);
  assert.strictEqual(effective({ ...rules, boost: { enabled: false }, bigExact: { enabled: false } }, { month: 3, season: '2026-27' }), null);
  assert.deepStrictEqual(effective({ ...rules, from: null }, { month: 12, season: '2026-27' }), BOTH);
});

test('nextMonth', () => {
  assert.strictEqual(nextMonth(new Date(2026, 11, 17)), '2027-01');
  assert.strictEqual(nextMonth(new Date(2027, 0, 31)), '2027-02');
});
