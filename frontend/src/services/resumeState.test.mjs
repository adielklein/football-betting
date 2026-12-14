import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readResume, saveResume, resumeHash, isBareLaunch, RESUME_TTL_MS } from './resumeState.js';

const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('saved state comes back for the same user within the TTL', () => {
  const storage = mem();
  saveResume('u1', { hash: '#/leaderboard' }, { storage, now: 1000 });
  assert.equal(readResume('u1', { storage, now: 2000 }).hash, '#/leaderboard');
});

test('expired or other user state is ignored', () => {
  const storage = mem();
  saveResume('u1', { hash: '#/stats' }, { storage, now: 0 });
  assert.equal(readResume('u1', { storage, now: RESUME_TTL_MS + 1 }), null);
  assert.equal(readResume('u2', { storage, now: 10 }), null);
});

test('patches merge and refresh the timestamp', () => {
  const storage = mem();
  saveResume('u1', { hash: '#/stats' }, { storage, now: 0 });
  saveResume('u1', { scroll: { stats: 300 } }, { storage, now: RESUME_TTL_MS - 5 });
  const s = readResume('u1', { storage, now: RESUME_TTL_MS + 100 });
  assert.equal(s.hash, '#/stats');
  assert.deepEqual(s.scroll, { stats: 300 });
});

test('resume only on a bare launch, never over a deep link', () => {
  const storage = mem();
  saveResume('u1', { hash: '#/leaderboard' }, { storage, now: 0 });
  assert.equal(resumeHash('u1', '', { storage, now: 5 }), '#/leaderboard');
  assert.equal(resumeHash('u1', '#/', { storage, now: 5 }), '#/leaderboard');
  assert.equal(resumeHash('u1', '#/stats', { storage, now: 5 }), null);
  assert.ok(isBareLaunch('#'));
});
