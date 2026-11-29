const test = require('node:test');
const assert = require('node:assert/strict');
const { prefixed, splitMultiLeague } = require('./leagueNotify');

test('שם הליגה בכותרת', () => {
  assert.equal(prefixed('ליגת החברים', '⏰ 2 משחקים'), 'ליגת החברים · ⏰ 2 משחקים');
  assert.equal(prefixed(null, '⏰ 2 משחקים'), '⏰ 2 משחקים');
});

test('בלי משתמשים - בלי שאילתה', async () => {
  const r = await splitMultiLeague([]);
  assert.equal(r.multi.size + r.single.size, 0);
});
