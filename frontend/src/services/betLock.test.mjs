import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMatchLocked, weekRevealed, nextLockAt, lockModeOf } from './betLock.js';

const T = Date.parse('2026-11-28T15:00:00Z');
const H = 3600000;
const ms = [{ fullDate: new Date(T) }, { fullDate: new Date(T + 3 * H) }, {}];
const week = { active: true, lockMode: 'match', firstLockAt: new Date(T), lockTime: new Date(T + 3 * H) };

test('per match lock, matches without time close with the first one', () => {
  assert.equal(isMatchLocked(week, ms[0], ms, T - 1), false);
  assert.equal(isMatchLocked(week, ms[0], ms, T), true);
  assert.equal(isMatchLocked(week, ms[1], ms, T + H), false);
  assert.equal(isMatchLocked(week, ms[2], ms, T), true);
});

test('legacy week locks together', () => {
  const legacy = { active: true, lockTime: new Date(T) };
  assert.equal(lockModeOf(legacy), 'week');
  assert.equal(isMatchLocked(legacy, ms[1], ms, T), true);
});

test('revealed from the first lock; next lock skips started matches', () => {
  assert.equal(weekRevealed(week, T - 1), false);
  assert.equal(weekRevealed(week, T), true);
  assert.equal(nextLockAt(week, ms, T + 1), T + 3 * H);
  assert.equal(nextLockAt(week, ms, T + 4 * H), null);
});

import { byKickoff } from './betLock.js';

test('byKickoff: by kickoff time regardless of league, stable on ties, missing last', () => {
  const m = (id, fullDate) => ({ _id: id, fullDate });
  const out = byKickoff([
    m('pl-sat-20', '2026-12-19T20:00:00Z'),
    m('pl-sun-14', '2026-12-20T14:00:00Z'),
    m('none', null),
    m('ll-sat-17', '2026-12-19T17:00:00Z'),
    m('ll-sat-20', '2026-12-19T20:00:00Z')
  ]).map((x) => x._id);
  assert.deepEqual(out, ['ll-sat-17', 'pl-sat-20', 'll-sat-20', 'pl-sun-14', 'none']);
});
