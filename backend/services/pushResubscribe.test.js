const test = require('node:test');
const assert = require('node:assert');
const { resubscribe, swapSubscription, rememberGone } = require('./pushResubscribe');

const sub = (ep) => ({ endpoint: ep, expirationTime: null, keys: { p256dh: 'P', auth: 'A' } });
const NOW = new Date('2026-12-20T00:10:00Z');

test('swapSubscription: מחליף את הכתובת הישנה בחדשה ושומר את פרטי המכשיר', () => {
  const user = { pushSettings: { enabled: true, subscriptions: [{ ...sub('https://fcm/old'), model: 'SM-A556B', userAgent: 'UA' }, sub('https://apple/other')] } };
  assert.strictEqual(swapSubscription(user, 'https://fcm/old', sub('https://fcm/new'), { now: NOW, env: 'production' }), true);
  const eps = user.pushSettings.subscriptions.map((s) => s.endpoint);
  assert.deepStrictEqual(eps, ['https://apple/other', 'https://fcm/new']);
  const n = user.pushSettings.subscriptions[1];
  assert.strictEqual(n.model, 'SM-A556B'); assert.strictEqual(n.env, 'production'); assert.strictEqual(n.renewedBy, 'sw');
});

test('swapSubscription: כתובת שכבר נמחקה (410) נמצאת ברשימת הכתובות שמתו, והמכשיר חוזר', () => {
  const user = { name: 'תור', pushSettings: { enabled: true, lostAt: null, subscriptions: [{ ...sub('https://fcm/old'), model: 'M' }] } };
  rememberGone(user, ['https://fcm/old'], NOW);
  user.pushSettings.subscriptions = []; user.pushSettings.enabled = false; user.pushSettings.lostAt = NOW;
  assert.strictEqual(user.pushSettings.goneEndpoints[0].model, 'M');
  assert.strictEqual(swapSubscription(user, 'https://fcm/old', sub('https://fcm/new'), { now: new Date(NOW.getTime() + 3600e3) }), true);
  assert.strictEqual(user.pushSettings.subscriptions.length, 1);
  assert.strictEqual(user.pushSettings.enabled, true);
  assert.strictEqual(user.pushSettings.lostAt, null);
  assert.strictEqual(user.pushSettings.goneEndpoints.length, 0);
});

test('swapSubscription: כתובת לא מוכרת או ישנה מדי - לא נוגע', () => {
  const user = { pushSettings: { subscriptions: [sub('https://fcm/a')], goneEndpoints: [{ endpoint: 'https://fcm/old', at: new Date('2026-12-01') }] } };
  assert.strictEqual(swapSubscription(user, 'https://fcm/zzz', sub('https://fcm/new'), { now: NOW }), false);
  assert.strictEqual(swapSubscription(user, 'https://fcm/old', sub('https://fcm/new'), { now: NOW }), false);
  assert.deepStrictEqual(user.pushSettings.subscriptions.map((s) => s.endpoint), ['https://fcm/a']);
});

test('rememberGone: שומר עד 5 אחרונות, החדשות ראשונות', () => {
  const user = { pushSettings: { subscriptions: [] } };
  for (let i = 0; i < 7; i++) rememberGone(user, [`https://fcm/${i}`], NOW);
  assert.deepStrictEqual(user.pushSettings.goneEndpoints.map((g) => g.endpoint), ['https://fcm/6', 'https://fcm/5', 'https://fcm/4', 'https://fcm/3', 'https://fcm/2']);
});

test('resubscribe: מוצא, שומר ומחזיר ok; קלט פסול או לא מוכר נדחה', async () => {
  let saved = 0, q = null;
  const doc = { name: 'תור', pushSettings: { subscriptions: [sub('https://fcm/old')] }, markModified() {}, save: async () => { saved++; } };
  const User = { findOne: async (query) => { q = query; return query.$or[0]['pushSettings.subscriptions.endpoint'] === 'https://fcm/old' ? doc : null; } };
  assert.deepStrictEqual(await resubscribe({ oldEndpoint: 'https://fcm/old', subscription: sub('https://fcm/new') }, { User, now: NOW, env: 'production' }), { ok: true });
  assert.strictEqual(saved, 1); assert.ok(q.$or[1]['pushSettings.goneEndpoints.endpoint']);
  assert.strictEqual(doc.pushSettings.subscriptions[0].endpoint, 'https://fcm/new');
  assert.strictEqual((await resubscribe({ oldEndpoint: 'https://fcm/x', subscription: sub('https://fcm/new') }, { User, now: NOW })).ok, false);
  assert.strictEqual((await resubscribe({ oldEndpoint: 'http://bad', subscription: sub('https://fcm/new') }, { User })).reason, 'invalid');
  assert.strictEqual((await resubscribe({ oldEndpoint: 'https://fcm/old', subscription: { endpoint: 'https://fcm/n' } }, { User })).reason, 'invalid');
  assert.strictEqual(saved, 1);
});
