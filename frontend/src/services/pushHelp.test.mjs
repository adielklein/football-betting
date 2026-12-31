import test from 'node:test';
import assert from 'node:assert/strict';
import { pushHelp } from './pushHelp.js';

const SAMSUNG = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36';
test('הוראות לסמסונג רק בדפדפן של סמסונג, ורק כשהטלפון הוא שחסם', () => {
  assert.equal(pushHelp(SAMSUNG, 'subscribe').steps.length, 4);
  assert.ok(pushHelp(SAMSUNG, 'permission'));
  assert.equal(pushHelp(SAMSUNG, 'save'), null);
  assert.equal(pushHelp(SAMSUNG.replace('SamsungBrowser/31.0 ', ''), 'subscribe'), null);
  assert.equal(pushHelp(undefined, 'subscribe'), null);
});
