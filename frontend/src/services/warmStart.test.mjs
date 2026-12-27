import { test } from 'node:test';
import assert from 'node:assert/strict';
import { warmEligible, freshEnough, WARM_WINDOW_MS, WARM_MAX_AGE_MS, LIVE_MAX_AGE_MS, isLiveUrl } from './warmStart.js';

const base = { url: 'https://x/api/weeks', method: 'GET', now: 1000, start: 0, isClosed: false, seen: new Set() };

test('GET to the API right after launch is eligible', () => {
  assert.equal(warmEligible(base), true);
});

test('not after the window, after a change, twice, or for no-store/auth', () => {
  assert.equal(warmEligible({ ...base, now: WARM_WINDOW_MS + 1 }), false);
  assert.equal(warmEligible({ ...base, isClosed: true }), false);
  assert.equal(warmEligible({ ...base, seen: new Set([base.url]) }), false);
  assert.equal(warmEligible({ ...base, cache: 'no-store' }), false);
  assert.equal(warmEligible({ ...base, method: 'POST' }), false);
  assert.equal(warmEligible({ ...base, url: 'https://x/api/auth/users' }), false);
  assert.equal(warmEligible({ ...base, url: 'https://x/logo.png' }), false);
});

test('cached responses older than the max age are not shown', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  assert.equal(freshEnough(String(now - 3600000), now), true);
  assert.equal(freshEnough(String(now - WARM_MAX_AGE_MS - 1000), now), false);
  assert.equal(freshEnough('garbage', now), false);
  assert.equal(freshEnough(null, now), false);
});

test('live data is only served warm for a couple of minutes', () => {
  const now = Date.parse('2026-12-27T15:56:00Z');
  assert.equal(isLiveUrl('https://x/api/external/live/abc'), true);
  assert.equal(isLiveUrl('https://x/api/external/live-table/abc'), true);
  assert.equal(isLiveUrl('https://x/api/external/insights/abc'), false);
  assert.equal(isLiveUrl('https://x/api/scores/week/abc'), false);
  assert.equal(freshEnough(String(now - 60000), now, LIVE_MAX_AGE_MS), true);
  assert.equal(freshEnough(String(now - 20 * 3600000), now, LIVE_MAX_AGE_MS), false);
});
