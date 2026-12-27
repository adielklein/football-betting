const test = require('node:test');
const assert = require('node:assert');
const { resolveMonth, buildMonthStatus, monthChart } = require('./monthStatus');
const { chartOf, READ_TOOLS, toolsFor } = require('./goliAgent');

const now = new Date('2026-12-27T18:00:00Z');
const players = [{ _id: 'a', name: 'אבי' }, { _id: 'b', name: 'בני' }, { _id: 'c', name: 'גדי' }, { _id: 'd', name: 'דני' }];

test('כל צורה של חודש מגיעה לפורמט של המסד', () => {
  for (const v of [undefined, '', '2026-12', 12, '12', 'דצמבר']) assert.equal(resolveMonth(v, now), '2026-12');
  assert.equal(resolveMonth('last', now), '2026-11');
  assert.equal(resolveMonth('last', new Date('2027-01-05T10:00:00Z')), '2026-12');
  assert.equal(resolveMonth('דצמבר', new Date('2027-01-05T10:00:00Z')), '2026-12');
  assert.equal(resolveMonth('בלה', now), null);
  assert.equal(resolveMonth('13', now), null);
});
test('שילם, ממתין, לא שילם ולא משתתף - כל אחד בנפרד', () => {
  const r = buildMonthStatus({ players, payments: [{ userId: 'a', status: 'paid' }, { userId: 'b', status: 'pending' }], excludedIds: ['d'], payLink: 'https://x' });
  assert.deepEqual([r.paid, r.pendingApproval, r.unpaidAndParticipating, r.notParticipating], [['אבי'], ['בני'], ['גדי'], ['דני']]);
  assert.deepEqual(r.counts, { players: 4, participating: 3, notParticipating: 1, paid: 1, pending: 1, unpaid: 1 });
  assert.ok(!r.note);
  const chart = chartOf(monthChart({ league: 'ל', month: 'דצמבר 2026', ...r }));
  assert.equal(chart.rows.length, 4);
});
test('ליגה בלי תשלום באפליקציה: לא אומרים שכולם לא שילמו', () => {
  assert.match(buildMonthStatus({ players }).note, /אי אפשר לדעת/);
});
test('הכלי למנהל הראשי בלבד', () => {
  assert.ok(READ_TOOLS.has('month_status'));
  assert.ok(toolsFor('admin').some((t) => t.name === 'month_status'));
  assert.ok(!toolsFor('manager').some((t) => t.name === 'month_status'));
});
