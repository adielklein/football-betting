const { test } = require('node:test');
const assert = require('node:assert/strict');
const { monthKey, validMonth, cleanPayLink } = require('./payments');

test('month is by Israel time', () => {
  // 30.11 בשעה 22:30 UTC = 1.12 בחצות וחצי בישראל
  assert.equal(monthKey(new Date('2026-11-30T22:30:00Z')), '2026-12');
  assert.equal(monthKey(new Date('2026-11-30T21:00:00Z')), '2026-11');
});

test('valid month', () => {
  assert.ok(validMonth('2026-12'));
  assert.ok(!validMonth('2026-13'));
  assert.ok(!validMonth('12-2026'));
});

test('pay link: https only, empty clears', () => {
  assert.equal(cleanPayLink(''), '');
  assert.equal(cleanPayLink('  '), '');
  assert.equal(cleanPayLink('https://www.bitpay.co.il/app/share-info?i=123'), 'https://www.bitpay.co.il/app/share-info?i=123');
  assert.equal(cleanPayLink('http://x.com'), null);
  assert.equal(cleanPayLink('javascript:alert(1)'), null);
  assert.equal(cleanPayLink('not a link'), null);
  assert.equal(cleanPayLink(`https://x.com/${'a'.repeat(400)}`), null);
});
