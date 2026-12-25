import test from 'node:test';
import assert from 'node:assert';
import { etEligible, etOffered, validGuess, etHit } from './extraTime.js';

const s = (a, b) => ({ team1Goals: a, team2Goals: b });
const rules = { extraTime: { points: 1 } };
const cup = { et: { auto: true, override: null } };

test('מוצע רק כשהכלל דלוק, במשחק מתאים, ולמי שהימר תיקו', () => {
  assert.equal(etOffered(rules, cup, s(1, 1)), true);
  assert.equal(etOffered(null, cup, s(1, 1)), false);
  assert.equal(etOffered({ extraTime: null }, cup, s(1, 1)), false);
  assert.equal(etOffered(rules, { et: { auto: false } }, s(1, 1)), false);
  assert.equal(etOffered(rules, {}, s(1, 1)), false);
  assert.equal(etOffered(rules, cup, s(2, 1)), false);
  assert.equal(etOffered(rules, cup, {}), false);
});
test('המנהל דורס', () => {
  assert.equal(etEligible({ et: { auto: true, override: false } }), false);
  assert.equal(etEligible({ et: { auto: null, override: true } }), true);
});
test('ניחוש ופגיעה', () => {
  assert.equal(validGuess(s(1, 1), s('1', '2')), true);
  assert.equal(validGuess(s(1, 1), s('0', '2')), false);
  assert.equal(validGuess(s(1, 1), s('', '2')), false);
  assert.equal(etHit(s(1, 1), s(1, 2), s(1, 2)), true);
  assert.equal(etHit(s(1, 1), s(1, 2), s(2, 1)), false);
  assert.equal(etHit(s(1, 1), s(1, 2), null), false);
});
