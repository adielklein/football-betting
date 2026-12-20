import test from 'node:test';
import assert from 'node:assert/strict';
import { createThread, stepThread, threadStretch, rubber } from './pullThread.js';

const pinEnds = (t) => {
  t.p[0].pin = { x: t.p[0].x, y: t.p[0].y };
  t.p[t.p.length - 1].pin = { x: t.p[t.p.length - 1].x, y: t.p[t.p.length - 1].y };
};

test('a thread pinned at both ends settles near its line and is not stretched', () => {
  const t = createThread({ x1: 0, x2: 300, y: 50 });
  pinEnds(t);
  for (let i = 0; i < 200; i += 1) stepThread(t);
  const mid = t.p[20];
  assert.ok(mid.y > 50 && mid.y < 66, `droops only slightly (${mid.y})`);
  assert.ok(threadStretch(t) < 0.12, 'only its built-in tension');
});

test('pulling the middle down stretches it', () => {
  const t = createThread({ x1: 0, x2: 300, y: 50 });
  pinEnds(t);
  t.p[20].pin = { x: 150, y: 140 };
  for (let i = 0; i < 50; i += 1) stepThread(t);
  assert.ok(threadStretch(t) > 0.2);
});

test('after a cut, each half hangs from its own peg', () => {
  const t = createThread({ x1: 0, x2: 300, y: 50 });
  pinEnds(t);
  t.cut = 12;
  for (let i = 0; i < 400; i += 1) stepThread(t);
  // the free ends fell below the pegs and stayed attached through the chain
  assert.ok(t.p[12].y > 100);
  assert.ok(t.p[13].y > 100);
  assert.ok(Math.hypot(t.p[1].x - t.p[0].x, t.p[1].y - t.p[0].y) <= t.rest * 1.05);
});

test('rubber band resistance', () => {
  assert.equal(rubber(-5), 0);
  assert.ok(rubber(100) < 100);
  assert.ok(rubber(2000) <= 240);
  assert.ok(rubber(250) > 130);
});
