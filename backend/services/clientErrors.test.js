const test = require('node:test');
const assert = require('node:assert');
const { normalize, fingerprintOf, deviceOf, titleOf } = require('./clientErrors');

test('אותה תקלה עם מספרים אחרים = אותה טביעת אצבע', () => {
  const a = fingerprintOf({ kind: 'api', screen: 'x', message: 'POST /api/bets/65a1b2c3d4e5f6a7b8c9d0e1 → 500' });
  const b = fingerprintOf({ kind: 'api', screen: 'x', message: 'POST /api/bets/75a1b2c3d4e5f6a7b8c9d0e2 → 500' });
  assert.strictEqual(a, b);
  assert.strictEqual(normalize('line 12 col 4'), 'line # col #');
});

test('מכשיר וכותרת', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
  assert.strictEqual(deviceOf(ios), 'אייפון · iOS 17 · Safari');
  assert.strictEqual(titleOf({ kind: 'crash', screen: 'player:leaderboard' }), 'מסך טבלה קרס');
  assert.strictEqual(titleOf({ kind: 'api', message: 'POST /api/bets → 500' }), 'שמירת הימור נכשלה');
  assert.strictEqual(titleOf({ kind: 'push' }), 'הרשמה להתראות נכשלה');
});

test('הדפדפן של סמסונג לא מוצג ככרום, ו"Android 10; K" לא מוצג כגרסה', () => {
  const K = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
  assert.strictEqual(deviceOf(`${K} SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36`), 'אנדרואיד · Samsung Internet');
  assert.strictEqual(deviceOf(`${K} Chrome/148.0.0.0 Mobile Safari/537.36`), 'אנדרואיד · Chrome');
  assert.match(deviceOf('Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'), /Android 13 · Chrome$/);
});
