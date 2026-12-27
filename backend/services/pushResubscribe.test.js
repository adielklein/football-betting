const test = require('node:test');
const assert = require('node:assert');
const { resubscribe, swapSubscription, rememberGone } = require('./pushResubscribe');

const sub = (ep) => ({ endpoint: ep, expirationTime: null, keys: { p256dh: 'P', auth: 'A' } });
const NOW = new Date('2026-12-20T00:10:00Z');

test('swapSubscription: מחליף את הכתובת הישנה בחדשה ושומר את פרטי המכשיר', () => {
  const user = { pushSettings: { enabled: true, subscriptions: [{ ...sub('https://fcm.googleapis.com/old'), model: 'SM-A556B', userAgent: 'UA' }, sub('https://web.push.apple.com/other')] } };
  assert.strictEqual(swapSubscription(user, 'https://fcm.googleapis.com/old', sub('https://fcm.googleapis.com/new'), { now: NOW, env: 'production' }), true);
  const eps = user.pushSettings.subscriptions.map((s) => s.endpoint);
  assert.deepStrictEqual(eps, ['https://web.push.apple.com/other', 'https://fcm.googleapis.com/new']);
  const n = user.pushSettings.subscriptions[1];
  assert.strictEqual(n.model, 'SM-A556B'); assert.strictEqual(n.env, 'production'); assert.strictEqual(n.renewedBy, 'sw');
});

test('swapSubscription: כתובת שכבר נמחקה (410) נמצאת ברשימת הכתובות שמתו, והמכשיר חוזר', () => {
  const user = { name: 'תור', pushSettings: { enabled: true, lostAt: null, subscriptions: [{ ...sub('https://fcm.googleapis.com/old'), model: 'M' }] } };
  rememberGone(user, ['https://fcm.googleapis.com/old'], NOW);
  user.pushSettings.subscriptions = []; user.pushSettings.enabled = false; user.pushSettings.lostAt = NOW;
  assert.strictEqual(user.pushSettings.goneEndpoints[0].model, 'M');
  assert.strictEqual(swapSubscription(user, 'https://fcm.googleapis.com/old', sub('https://fcm.googleapis.com/new'), { now: new Date(NOW.getTime() + 3600e3) }), true);
  assert.strictEqual(user.pushSettings.subscriptions.length, 1);
  assert.strictEqual(user.pushSettings.enabled, true);
  assert.strictEqual(user.pushSettings.lostAt, null);
  assert.strictEqual(user.pushSettings.goneEndpoints.length, 0);
});

test('swapSubscription: כתובת לא מוכרת או ישנה מדי - לא נוגע', () => {
  const user = { pushSettings: { subscriptions: [sub('https://fcm.googleapis.com/a')], goneEndpoints: [{ endpoint: 'https://fcm.googleapis.com/old', at: new Date('2026-12-01') }] } };
  assert.strictEqual(swapSubscription(user, 'https://fcm.googleapis.com/zzz', sub('https://fcm.googleapis.com/new'), { now: NOW }), false);
  assert.strictEqual(swapSubscription(user, 'https://fcm.googleapis.com/old', sub('https://fcm.googleapis.com/new'), { now: NOW }), false);
  assert.deepStrictEqual(user.pushSettings.subscriptions.map((s) => s.endpoint), ['https://fcm.googleapis.com/a']);
});

test('rememberGone: שומר עד 5 אחרונות, החדשות ראשונות', () => {
  const user = { pushSettings: { subscriptions: [] } };
  for (let i = 0; i < 7; i++) rememberGone(user, [`https://fcm.googleapis.com/${i}`], NOW);
  assert.deepStrictEqual(user.pushSettings.goneEndpoints.map((g) => g.endpoint), ['https://fcm.googleapis.com/6', 'https://fcm.googleapis.com/5', 'https://fcm.googleapis.com/4', 'https://fcm.googleapis.com/3', 'https://fcm.googleapis.com/2']);
});

test('resubscribe: מוצא, שומר ומחזיר ok; קלט פסול או לא מוכר נדחה', async () => {
  let saved = 0, q = null;
  const doc = { name: 'תור', pushSettings: { subscriptions: [sub('https://fcm.googleapis.com/old')] }, markModified() {}, save: async () => { saved++; } };
  const User = { findOne: async (query) => { q = query; return query.$or[0]['pushSettings.subscriptions.endpoint'] === 'https://fcm.googleapis.com/old' ? doc : null; } };
  assert.deepStrictEqual(await resubscribe({ oldEndpoint: 'https://fcm.googleapis.com/old', subscription: sub('https://fcm.googleapis.com/new') }, { User, now: NOW, env: 'production' }), { ok: true });
  assert.strictEqual(saved, 1); assert.ok(q.$or[1]['pushSettings.goneEndpoints.endpoint']);
  assert.strictEqual(doc.pushSettings.subscriptions[0].endpoint, 'https://fcm.googleapis.com/new');
  assert.strictEqual((await resubscribe({ oldEndpoint: 'https://fcm.googleapis.com/x', subscription: sub('https://fcm.googleapis.com/new') }, { User, now: NOW })).ok, false);
  assert.strictEqual((await resubscribe({ oldEndpoint: 'http://bad', subscription: sub('https://fcm.googleapis.com/new') }, { User })).reason, 'invalid');
  assert.strictEqual((await resubscribe({ oldEndpoint: 'https://fcm.googleapis.com/old', subscription: { endpoint: 'https://fcm.googleapis.com/n' } }, { User })).reason, 'invalid');
  assert.strictEqual(saved, 1);
});
