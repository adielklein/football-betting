const test = require('node:test');
const assert = require('node:assert/strict');
const { pickLeague, leagueFilter, NOTHING } = require('./leagueScope');

const A = '0000000000000000000000aa', B = '0000000000000000000000bb', C = '0000000000000000000000cc';
const mine = [{ privateLeagueId: A, role: 'player' }, { privateLeagueId: B, role: 'manager' }];

test('ליגה שביקש וחבר בה', () => {
  assert.equal(pickLeague(mine, B, A).privateLeagueId, B);
  assert.equal(pickLeague(mine, B, A).role, 'manager');
});

test('ליגה שביקש ואינו חבר בה - לעולם לא נבחרת', () => {
  assert.equal(pickLeague(mine, C, null).privateLeagueId, A);
  assert.notEqual(pickLeague(mine, C, C).privateLeagueId, C);
});

test('בלי בקשה - האחרונה שבחר, אחרת הראשונה', () => {
  assert.equal(pickLeague(mine, null, B).privateLeagueId, B);
  assert.equal(pickLeague(mine, null, null).privateLeagueId, A);
});

test('בלי חברויות - בלי ליגה', () => {
  assert.equal(pickLeague([], A, A), null);
});

test('סינון שאילתות: ליגה, "הכל", ו"שום דבר" למי שאין ליגה', () => {
  assert.deepEqual(leagueFilter({ league: { id: A, all: false } }), { privateLeagueId: A });
  assert.deepEqual(leagueFilter({ league: { id: null, all: true } }), {});
  assert.deepEqual(leagueFilter({ league: { id: null, all: false } }), { privateLeagueId: NOTHING });
  assert.deepEqual(leagueFilter({}), { privateLeagueId: NOTHING });
});
