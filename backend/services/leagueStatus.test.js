const test = require('node:test');
const assert = require('node:assert');
const { buildStatus } = require('./leagueStatus');

const now = new Date('2026-12-20T12:00:00Z');
const players = [{ _id: 'a', name: 'אבי' }, { _id: 'b', name: 'בני' }, { _id: 'c', name: 'גיל' }];

test('מי עוד לא הימר - רק על משחקים פתוחים, בלי מוחרגים', () => {
  const week = {
    _id: 'w', name: 'מחזור 16', active: true, lockMode: 'match',
    matches: [{ _id: 'm1', fullDate: '2026-12-19T12:00:00Z' }, { _id: 'm2', fullDate: '2026-12-21T12:00:00Z' }, { _id: 'm3', fullDate: '2026-12-22T12:00:00Z' }]
  };
  const bets = [{ userId: 'a', matchId: 'm2' }, { userId: 'a', matchId: 'm3' }, { userId: 'b', matchId: 'm1' }, { userId: 'b', matchId: 'm2' }];
  const s = buildStatus({ week, players, bets, excluded: new Set(['c']), now });
  assert.strictEqual(s.betting.openMatches, 2);
  assert.deepStrictEqual(s.betting.missing.map((p) => [p.name, p.missing]), [['בני', 1]]);
  assert.strictEqual(s.betting.done, 1);
  assert.deepStrictEqual(s.betting.complete, [{ userId: 'a', name: 'אבי' }]);
  assert.strictEqual(s.betting.players, 2);
  assert.strictEqual(new Date(s.betting.nextLock).toISOString(), '2026-12-21T12:00:00.000Z');
});

test('לא נכנסו 14 ימים ומעלה, ומי שאין לו כניסה בכלל ראשון', () => {
  const lastSeen = new Map([['a', new Date('2026-12-19')], ['b', new Date('2026-11-30')]]);
  const s = buildStatus({ players, lastSeen, now });
  assert.deepStrictEqual(s.idle.map((p) => [p.name, p.days]), [['גיל', null], ['בני', 20]]);
  assert.strictEqual(s.betting, null);
  assert.strictEqual(s.pay, null);
});

test('מי שחסר לו הימור מסומן אם אפשר להשיג אותו בהתראה, בלי לחשוף את פרטי המכשיר', () => {
  const week = { _id: 'w', name: 'מחזור', active: true, lockMode: 'match', matches: [{ _id: 'm', fullDate: '2026-12-21T12:00:00Z' }] };
  const ps = [{ _id: 'a', name: 'אבי', pushSettings: { enabled: true, subscriptions: [{ endpoint: 'secret' }] } }, { _id: 'b', name: 'בני', pushSettings: { enabled: false, subscriptions: [{ endpoint: 'secret' }] } }];
  const s = buildStatus({ week, players: ps, now });
  assert.deepStrictEqual(s.betting.missing.map((p) => p.canNotify), [true, false]);
  assert.ok(!JSON.stringify(s).includes('secret'));
});
