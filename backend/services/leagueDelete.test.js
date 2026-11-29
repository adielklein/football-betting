const test = require('node:test');
const assert = require('node:assert/strict');
const { purgeDateFor, DAY } = require('./leagueDelete');

test('תקופת חסד רגילה - נמחקת סופית אחרי X ימים', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  assert.equal(purgeDateFor({ graceDays: 30, requireApproval: false }, now).getTime(), now + 30 * DAY);
});

test('"רק באישור" - אין תאריך מחיקה, לא נמחקת לבד אף פעם', () => {
  assert.equal(purgeDateFor({ graceDays: 30, requireApproval: true }), null);
});
