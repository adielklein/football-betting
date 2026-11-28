const test = require('node:test');
const assert = require('node:assert');
const { applyReaction, summarize, REACTIONS } = require('./betReactions');

test('תגובה חדשה נוספת', () => {
  const r = applyReaction([], 'u1', '🔥');
  assert.strictEqual(r.added, true);
  assert.deepStrictEqual(r.reactions.map((x) => x.emoji), ['🔥']);
});

test('אותו אימוג\'י שוב מבטל', () => {
  const r = applyReaction([{ userId: 'u1', emoji: '🔥' }], 'u1', '🔥');
  assert.strictEqual(r.added, false);
  assert.strictEqual(r.reactions.length, 0);
});

test('אימוג\'י אחר מחליף - תגובה אחת למשתמש', () => {
  const r = applyReaction([{ userId: 'u1', emoji: '🔥' }, { userId: 'u2', emoji: '😂' }], 'u1', '🤡');
  assert.deepStrictEqual(r.reactions.map((x) => `${x.userId}${x.emoji}`).sort(), ['u1🤡', 'u2😂'].sort());
});

test('החלפה לא מאפסת את "כבר נשלחה התראה"', () => {
  const r = applyReaction([{ userId: 'u1', emoji: '🔥', notified: true }], 'u1', '🤡');
  assert.strictEqual(r.reactions[0].notified, true);
});

test('סיכום: ספירה והתגובה שלי', () => {
  const s = summarize([{ userId: 'a', emoji: '🔥' }, { userId: 'b', emoji: '🔥' }, { userId: 'me', emoji: '😂' }], 'me');
  assert.deepStrictEqual(s, { counts: { '🔥': 2, '😂': 1 }, mine: '😂' });
});

test('שש תגובות קבועות', () => assert.strictEqual(REACTIONS.length, 6));
