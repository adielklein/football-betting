import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReaction, summarize, newReactionsOnMine } from './betReactions.js';

test('הוספה, החלפה וביטול', () => {
  let r = applyReaction([], 'me', '🔥');
  assert.deepStrictEqual(summarize(r, 'me'), { counts: { '🔥': 1 }, mine: '🔥' });
  r = applyReaction(r, 'me', '😂');
  assert.deepStrictEqual(summarize(r, 'me'), { counts: { '😂': 1 }, mine: '😂' });
  r = applyReaction(r, 'me', '😂');
  assert.deepStrictEqual(summarize(r, 'me'), { counts: {}, mine: null });
});

test('תגובות חדשות על ההימורים שלי בלבד, ולא שלי', () => {
  const bets = [
    { _id: 'b1', userId: { _id: 'me' }, reactions: [{ userId: 'dan', emoji: '🤡', at: '2026-11-28T10:00:00Z' }, { userId: 'ron', emoji: '😂', at: '2026-11-27T10:00:00Z' }] },
    { _id: 'b2', userId: { _id: 'dan' }, reactions: [{ userId: 'me', emoji: '🔥', at: '2026-11-28T11:00:00Z' }] }
  ];
  assert.deepStrictEqual(newReactionsOnMine(bets, 'me', Date.parse('2026-11-28T00:00:00Z')), [{ emoji: '🤡', betId: 'b1' }]);
});
