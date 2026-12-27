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

// כל מודל וכל שדה חדש חייב להיות ידוע לרובוגול, או מוסתר בכוונה
test('אין מודל שנשכח: כל קובץ ב-models מתועד או מוסתר', () => {
  const { HIDDEN } = require('./agentData');
  const known = new Set([...Object.values(COLLECTIONS).map((c) => c.model), ...Object.keys(HIDDEN)]);
  const all = require('fs').readdirSync(require('path').join(__dirname, '../models')).filter((f) => f.endsWith('.js') && !f.includes('.test.')).map((f) => f.replace('.js', ''));
  assert.deepEqual(all.filter((m) => !known.has(m)), []);
});

test('התיאור כולל סוגים, ערכים אפשריים ופורמט חודש', () => {
  const s = schemaText();
  assert.match(s, /status\((pending\|paid)\)/);
  assert.match(s, /month\(טקסט\)/);
  assert.match(s, /month\(מספר\)/);
  assert.ok(!/endpoint|p256dh|tokenVersion|inviteCode/.test(s));
});

test('הפניה לשדה רגיש נחסמת גם בשם אחר', () => {
  assert.throws(() => revive([{ $project: { x: '$passwordPlain' } }]), /אסור/);
  assert.throws(() => revive([{ $project: { x: '$u.password' } }]), /אסור/);
  assert.throws(() => revive({ passwordPlain: '1234' }), /אסור/);
});

test('unresolvedEmpty: רק אם השאילתה האחרונה באוסף עדיין חשודה', () => {
  const { unresolvedEmpty } = require('./agentData');
  const bad = { name: 'query_data', collection: 'payments', data: { rows: [], empty: { suspicious: ['month'], meaning: 'x', conditions: [] } } };
  assert.ok(unresolvedEmpty([bad]));
  assert.equal(unresolvedEmpty([bad, { ...bad, data: { rows: [1] } }]), null);
  assert.equal(unresolvedEmpty([]), null);
});
