import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffRanks, readSeen, saveSeen, seenKey } from './rankMemory.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };

test('diffRanks: מי עלה, מי ירד, ניקוד קודם וסדר קודם', () => {
  const seen = { rows: [['גיא', 1, 40], ['רועי', 2, 38], ['ניב', 3, 30], ['בן', 4, 20]] };
  const now = [{ name: 'רועי', place: 1, score: 41.5 }, { name: 'גיא', place: 2, score: 40 }, { name: 'ניב', place: 3, score: 30 }, { name: 'חדש', place: 4, score: 3 }, { name: 'בן', place: 5, score: 20 }];
  const d = diffRanks(seen, now);
  assert.equal(d.changed, true);
  assert.deepEqual(d.moves['רועי'], { move: 1, from: 38, place: 2 });
  assert.deepEqual(d.moves['גיא'], { move: -1, from: 40, place: 1 });
  assert.deepEqual(d.moves['בן'], { move: -1, from: 20, place: 4 });
  assert.equal(d.moves['ניב'], undefined);
  assert.equal(d.moves['חדש'], undefined);
  assert.deepEqual(d.order, ['גיא', 'רועי', 'ניב', 'בן', 'חדש']);
});

test('diffRanks: בלי שינוי, ובלי מקום (שחקן ממוחשב / אין ניקוד) אין חץ', () => {
  assert.equal(diffRanks({ rows: [['a', 1, 5], ['b', 2, 3]] }, [{ name: 'a', place: 1, score: 5 }, { name: 'b', place: 2, score: 3 }]).changed, false);
  const d = diffRanks({ rows: [['bot', null, 5]] }, [{ name: 'bot', place: null, score: 9 }]);
  assert.deepEqual(d.moves.bot, { move: 0, from: 5, place: null });
});

test('saveSeen/readSeen: נשמר ונקרא, ושומר רק 40 אחרונים', () => {
  const s = mem();
  saveSeen(seenKey('u1', 'L1', 'g'), [{ name: 'a', place: 1, score: 5 }], s, 1);
  assert.deepEqual(readSeen(seenKey('u1', 'L1', 'g'), s).rows, [['a', 1, 5]]);
  for (let i = 0; i < 45; i++) saveSeen(seenKey('u1', null, `w${i}`), [], s, 10 + i);
  assert.equal(s.length, 40);
  assert.equal(readSeen(seenKey('u1', 'L1', 'g'), s), null);
  assert.ok(readSeen(seenKey('u1', null, 'w44'), s));
  assert.equal(readSeen('nope', s), null);
});
