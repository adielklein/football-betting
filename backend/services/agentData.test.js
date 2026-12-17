const test = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
const { revive, clean, COLLECTIONS, schemaText } = require('./agentData');

test('revive: מזהים ותאריכים הופכים לסוגים של מונגו', () => {
  const r = revive({ userId: '64f0c0ffee0000000000abcd', at: { $gte: { $date: '2026-12-01T00:00:00Z' } }, x: { $oid: '64f0c0ffee0000000000abce' } });
  assert.ok(r.userId instanceof mongoose.Types.ObjectId);
  assert.ok(r.at.$gte instanceof Date);
  assert.ok(r.x instanceof mongoose.Types.ObjectId);
});

test('revive: אופרטורים מסוכנים נחסמים, גם עמוק בפנים', () => {
  assert.throws(() => revive({ $where: 'sleep(1000)' }), /אסור/);
  assert.throws(() => revive([{ $match: {} }, { $out: 'users' }]), /אסור/);
  assert.throws(() => revive({ a: [{ b: { $function: {} } }] }), /אסור/);
});

test('clean: סיסמאות, מכשירים ומיילים לא יוצאים לסוכן', () => {
  const out = clean([{ name: 'דנה', password: 'h', passwordPlain: '1234', email: 'a@b.c', subscriptions: [{ endpoint: 'x' }], nested: { token: 't', ok: 1 } }]);
  assert.deepEqual(out, [{ name: 'דנה', nested: { ok: 1 } }]);
});

test('רשימת האוספים כוללת את מה שצריך ולא מעבר', () => {
  for (const c of ['users', 'bets', 'scores', 'weeks', 'matches']) assert.ok(COLLECTIONS[c], c);
  assert.ok(!COLLECTIONS.sessions);
  const s = schemaText();
  assert.ok(s.includes('bets'));
  assert.ok(!/passwordPlain/.test(s));
});
