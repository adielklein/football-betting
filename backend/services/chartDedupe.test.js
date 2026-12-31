const test = require('node:test');
const assert = require('node:assert/strict');
const { dedupeCharts } = require('./chartDedupe');

const table = (title, columns, rows, extra = {}) => ({ name: 'show_chart', args: { kind: 'table', title, columns, rows }, ...extra });
const auto = { auto: true };
const titles = (calls) => dedupeCharts(calls).map((c) => c.args?.title || c.name);
const COLS = ['שחקן', 'נקודות'];
const ROWS = [['דני', '12'], ['רון', '9.5'], ['גיל', '7']];

test('המודל מעתיק את הטבלה שכבר צורפה - נשארת המחושבת', () => {
  const copy = { name: 'show_chart', args: { kind: 'table', title: 'עותק', columns: COLS, rows: ROWS.map((cells) => ({ cells })) } };
  assert.deepEqual(titles([table('מחושב', COLS, ROWS, auto), copy]), ['מחושב']);
  assert.deepEqual(titles([table('מחושב', COLS, ROWS, auto), table('חלקי', COLS, ROWS.slice(0, 2))]), ['מחושב']);
});

test('קריאה חוזרת עם יותר שורות או עמודות מחליפה את הקודמת', () => {
  assert.deepEqual(titles([table('ראשון', COLS, ROWS.slice(0, 2), auto), table('שני', COLS, ROWS, auto)]), ['שני']);
  assert.deepEqual(titles([table('ראשון', COLS, ROWS, auto), table('שני', ['שחקן', 'בול', 'נקודות'], ROWS.map(([a, b], i) => [a, String(i), b]), auto)]), ['שני']);
  assert.deepEqual(titles([table('ראשון', COLS, ROWS, auto), table('שני', COLS, ROWS, auto)]), ['שני']);
});

test('replaces: ניסיון שתוקן יורד גם כשהתוכן שונה', () => {
  assert.deepEqual(titles([table('לא נכון', COLS, [['אבי', '1']], auto), table('נכון', COLS, ROWS, { ...auto, replaces: true })]), ['נכון']);
});

test('טבלאות שונות נשארות, וגם הצעות אחרות והסדר', () => {
  const calls = [table('שבוע 1', COLS, ROWS, auto), { name: 'push_league', args: {} }, table('שבוע 2', COLS, [['דני', '3'], ['רון', '9.5']], auto), table('לפי שבוע', ['שבוע', 'נקודות'], [['א', '12']], auto)];
  assert.deepEqual(titles(calls), ['שבוע 1', 'push_league', 'שבוע 2', 'לפי שבוע']);
});

test('גרף של אותם נתונים מחליף טבלה זהה, אבל לא טבלה עשירה יותר', () => {
  const bar = { name: 'show_chart', args: { kind: 'bar', title: 'גרף', labels: ['דני', 'רון', 'גיל'], series: [{ name: 'נקודות', values: [12, 9.5, 7] }] } };
  assert.deepEqual(titles([table('טבלה', COLS, ROWS, auto), bar]), ['גרף']);
  assert.deepEqual(titles([table('מלאה', [...COLS, 'בול'], ROWS.map((r) => [...r, '1']), auto), bar]), ['מלאה', 'גרף']);
});

test('שורות כפולות נספרות: שתיים לא נבלעות באחת', () => {
  assert.equal(titles([table('א', COLS, [['דני', '1'], ['דני', '1']], auto), table('ב', COLS, [['דני', '1'], ['רון', '2']], auto)]).length, 2);
});
