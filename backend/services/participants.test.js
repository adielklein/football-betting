const test = require('node:test');
const assert = require('node:assert');
const { keyOf, participants } = require('./participants');

test('חודש ועונה לתאריך: ינואר שייך לשנה השנייה של העונה', () => {
  assert.equal(keyOf(1, '2026-27'), '2027-01');
  assert.equal(keyOf(12, '2026-27'), '2026-12');
  assert.equal(keyOf(13, '2026-27'), null);
  assert.equal(keyOf(1, ''), null);
});

test('חודש שעבר, או בלי ליגה - אף אחד לא מתווסף (ובלי לפנות למסד)', async () => {
  const now = new Date('2027-01-01T09:00:00Z');
  assert.deepEqual(await participants({ league: { id: 'x' } }, { month: 12, season: '2026-27', now }), []);
  assert.deepEqual(await participants({ league: { all: true } }, { now }), []);
});
