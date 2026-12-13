const test = require('node:test');
const assert = require('node:assert');
const { buildMessage, dueOf, isDue, daysLeftNow, TEXTS } = require('./payReminder');

// 2026-12-28 20:30 בישראל = 18:30 UTC
const at = (iso) => new Date(iso);

test('מועד: 3 ימים לפני סוף דצמבר ב-20:00', () => {
  const cfg = { daysBefore: 3, hour: 20 };
  assert.equal(dueOf(cfg, at('2026-12-10T10:00:00Z')).day, 28);
  assert.equal(isDue(cfg, at('2026-12-28T17:30:00Z')), false); // 19:30 בישראל
  assert.equal(isDue(cfg, at('2026-12-28T18:05:00Z')), true);  // 20:05 בישראל
  assert.equal(isDue(cfg, at('2026-12-29T07:00:00Z')), true);
  assert.equal(isDue(cfg, at('2026-12-27T21:00:00Z')), false); // 23:00 ב-27
});

test('ביום האחרון, ופברואר קצר', () => {
  assert.equal(dueOf({ daysBefore: 0, hour: 10 }, at('2027-02-05T10:00:00Z')).day, 28);
  assert.equal(dueOf({ daysBefore: 7, hour: 10 }, at('2027-02-05T10:00:00Z')).day, 21);
});

test('חודש חדש לפי שעון ישראל', () => {
  // 31.12 22:30 UTC = 1.1 00:30 בישראל - כבר ינואר, נשארו 30 ימים
  assert.equal(daysLeftNow(at('2026-12-31T22:30:00Z')), 30);
});

test('טקסטים: נבחר, אקראי ומשלי, עם שם הליגה', () => {
  const m = buildMessage({ text: 'stoppage' }, 3, 'ליגת החברים');
  assert.equal(m.title, '🕐 תוספת זמן');
  assert.ok(m.body.startsWith('ליגת החברים · נשארו 3 ימים לחודש'));
  const r = buildMessage({ text: 'random' }, 3, '', () => 0.99);
  assert.equal(r.title, TEXTS[TEXTS.length - 1].title);
  const c = buildMessage({ text: 'custom', customTitle: 'היי', customBody: 'לשלם' }, 3, 'X');
  assert.deepEqual(c, { title: 'היי', body: 'X · לשלם' });
  assert.ok(buildMessage({ text: 'goal' }, 0, '').body.includes('נשאר היום'));
});
