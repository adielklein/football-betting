const test = require('node:test');
const assert = require('node:assert/strict');
const { isIdle } = require('./leagueIdle');

const day = 86400000, now = Date.parse('2027-03-01T00:00:00Z');
test('ליגה עם פעילות אחרונה לפני 61 יום - נטושה', () => {
  assert.equal(isIdle({ createdAt: new Date(now - 200 * day), lastBetAt: new Date(now - 61 * day) }, 60, now), true);
});
test('הימור לפני שבוע - פעילה, גם אם השבוע האחרון ישן', () => {
  assert.equal(isIdle({ createdAt: new Date(now - 200 * day), lastWeekAt: new Date(now - 100 * day), lastBetAt: new Date(now - 7 * day) }, 60, now), false);
});
test('ליגה חדשה שעוד לא התחילה - נספרת מיום הפתיחה', () => {
  assert.equal(isIdle({ createdAt: new Date(now - 10 * day) }, 60, now), false);
});
