const test = require('node:test');
const assert = require('node:assert/strict');
const { canCreateLeague, sanitizeLeagueCreation, DEFAULTS } = require('./appSettings');

const S = (o = {}) => ({ ...DEFAULTS.leagueCreation, ...o });
const player = { role: 'player' };

test('ברירת מחדל: סגור לכולם חוץ מהמנהל הראשי', () => {
  assert.equal(canCreateLeague({ user: player, settings: S(), ownedCount: 0, totalLeagues: 1 }).ok, false);
  assert.equal(canCreateLeague({ user: { role: 'admin' }, settings: S(), ownedCount: 9, totalLeagues: 99 }).ok, true);
});

test('משתמשים מסוימים: רק מי שסומן', () => {
  const s = S({ mode: 'selected' });
  assert.equal(canCreateLeague({ user: player, settings: s, ownedCount: 0, totalLeagues: 1 }).ok, false);
  assert.equal(canCreateLeague({ user: { ...player, canCreateLeagues: true }, settings: s, ownedCount: 0, totalLeagues: 1 }).ok, true);
});

test('כולם, עם מגבלות', () => {
  const s = S({ mode: 'all' });
  assert.equal(canCreateLeague({ user: player, settings: s, ownedCount: 1, totalLeagues: 3 }).ok, true);
  assert.equal(canCreateLeague({ user: player, settings: s, ownedCount: 2, totalLeagues: 3 }).ok, false);
  assert.equal(canCreateLeague({ user: player, settings: s, ownedCount: 0, totalLeagues: 15 }).ok, false);
  assert.equal(canCreateLeague({ user: { role: 'bot' }, settings: s, ownedCount: 0, totalLeagues: 1 }).ok, false);
});

test('ניקוי הגדרות', () => {
  assert.deepEqual(sanitizeLeagueCreation({ mode: 'x', maxMembers: 99999, maxLeagues: 'abc' }), { ...DEFAULTS.leagueCreation, maxMembers: 200 });
  assert.equal(sanitizeLeagueCreation({ mode: 'selected' }).mode, 'selected');
});
