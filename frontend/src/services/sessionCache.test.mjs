import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionMap } from './sessionCache.js';

const fakeStorage = () => { const s = new Map(); return { getItem: (k) => (s.has(k) ? s.get(k) : null), setItem: (k, v) => s.set(k, String(v)) }; };

test('נשמר ונקרא אחרי "טעינה מחדש" של האפליקציה', () => {
  const st = fakeStorage();
  const a = sessionMap('ins', st);
  a.set('M1', { data: { x: 1 }, at: 5 });
  const afterReload = sessionMap('ins', st);
  assert.ok(afterReload.has('M1'));
  assert.deepEqual(afterReload.get('M1'), { data: { x: 1 }, at: 5 });
});

test('אחסון חסום - עובד מהזיכרון', () => {
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  const m = sessionMap('ins', broken);
  m.set('a', 1);
  assert.equal(m.get('a'), 1);
});
