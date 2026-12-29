const test = require('node:test');
const assert = require('node:assert');
const { recordDelivery } = require('./pushDelivery');

const fakes = (match) => {
  const calls = { users: [], sent: [] };
  const User = { collection: { findOneAndUpdate: async (q, u) => { calls.users.push({ q, u }); return match(q) ? { _id: 'U1' } : null; } } };
  const SentPush = { updateOne: async (q, u) => { calls.sent.push({ q, u }); return {}; } };
  return { calls, User, SentPush };
};

test('recordDelivery: מוצא את המכשיר לפי הכתובת ומסמן הגעה', async () => {
  const f = fakes((q) => q['pushSettings.subscriptions.endpoint'] === 'https://fcm.googleapis.com/x');
  const now = new Date('2026-12-17T18:00:00Z');
  const ok = await recordDelivery({ endpoint: 'https://fcm.googleapis.com/x', nid: '64f0c0ffee0000000000abcd' }, { User: f.User, SentPush: f.SentPush, now });
  assert.strictEqual(ok, true);
  assert.deepStrictEqual(f.calls.users[0].u.$set, { 'pushSettings.subscriptions.$.lastDeliveredAt': now, 'pushSettings.lastDeliveredAt': now });
  assert.deepStrictEqual(f.calls.sent[0].u, { $addToSet: { delivered: 'U1' } });
});

test('recordDelivery: מבנה ישן, כתובת לא מוכרת, קלט פסול', async () => {
  const old = fakes((q) => !!q['pushSettings.subscription.endpoint']);
  assert.strictEqual(await recordDelivery({ endpoint: 'https://web.push.apple.com/y' }, { User: old.User, SentPush: old.SentPush }), true);
  assert.strictEqual(old.calls.sent.length, 0);
  const none = fakes(() => false);
  assert.strictEqual(await recordDelivery({ endpoint: 'https://x/y', nid: 'bad' }, { User: none.User, SentPush: none.SentPush }), false);
  assert.strictEqual(await recordDelivery({ endpoint: 'http://x' }, { User: none.User, SentPush: none.SentPush }), false);
  assert.strictEqual(await recordDelivery({}, { User: none.User, SentPush: none.SentPush }), false);
  assert.strictEqual(none.calls.users.length, 2);
});

test('זמן ההגעה: מחושב ממועד השליחה, וערך לא הגיוני נזרק', () => {
  const { delayOf, delayText } = require('./pushDelivery');
  const now = new Date(1_800_000_000_000);
  assert.equal(delayOf(String(now.getTime() - 5000), now), 5000);
  for (const bad of [undefined, 'x', '0', String(now.getTime() + 5000), String(now.getTime() - 30 * 3600e3), ['1', '2']]) assert.equal(delayOf(bad, now), null);
  assert.equal(delayText(5000), '5 שניות');
  assert.equal(delayText(4 * 60e3), '4 דקות');
});
