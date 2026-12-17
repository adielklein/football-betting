const test = require('node:test');
const assert = require('node:assert');
const { readStep, readDone, splitThought, thoughtTranslator } = require('./agentProgress');

test('readStep: תיאור בעברית של קריאת נתונים', () => {
  assert.strictEqual(readStep({ name: 'query_data', args: { collection: 'bets', op: 'aggregate' } }), 'מסכם בההימורים');
  assert.strictEqual(readStep({ name: 'query_data', args: { collection: 'scores', op: 'count' } }), 'סופר בהניקוד');
  assert.match(readStep({ name: 'server_logs', args: { search: 'push' } }), /לוגי השרת.*push/);
});

test('readDone: כמה שורות, ספירה, שגיאה', () => {
  assert.strictEqual(readDone({ rows: [1, 2, 3] }), 'נמצאו 3 שורות');
  assert.strictEqual(readDone({ rows: [] }), 'לא נמצאו שורות');
  assert.strictEqual(readDone({ count: 7 }), 'התוצאה: 7');
  assert.match(readDone({ error: 'bad' }), /נכשלה/);
});

test('splitThought: כותרת מודגשת וגוף', () => {
  assert.deepStrictEqual(splitThought('**Ranking scores**\n\nI am sorting.'), { title: 'Ranking scores', body: 'I am sorting.' });
  assert.deepStrictEqual(splitThought('plain'), { title: '', body: 'plain' });
});

test('thoughtTranslator: שומר על הסדר, מדלג על כישלון ומגביל כמות', async () => {
  const out = [];
  const delays = { a: 30, b: 0, c: 5 };
  const tr = thoughtTranslator((t) => out.push(t), {
    translate: (src) => new Promise((resolve, reject) => {
      const k = src.slice(-1);
      setTimeout(() => (k === 'c' ? reject(new Error('x')) : resolve('he-' + k)), delays[k] ?? 0);
    })
  });
  tr.push('**T**\n\na'); tr.push('b'); tr.push('c'); tr.push('d');
  await tr.flush(1000);
  assert.deepStrictEqual(out, ['he-a', 'he-b', 'he-d']);
  for (let i = 0; i < 20; i++) tr.push('e');
  await tr.flush(1000);
  assert.strictEqual(out.length, 3 + 4); // עד 8 מחשבות בסך הכל
});
