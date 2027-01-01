const test = require('node:test');
const assert = require('node:assert');
const { nextAt, limitText } = require('./nudgeLimit');

test('תזכורת של מנהל ליגה: פעם בשעה', () => {
  const last = new Date('2027-01-01T12:10:00Z');
  const at = (m) => last.getTime() + m * 60000;
  assert.equal(nextAt(null), null);
  assert.equal(nextAt(last, at(59)).toISOString(), '2027-01-01T13:10:00.000Z');
  assert.equal(nextAt(last, at(60)), null);
  assert.match(limitText(nextAt(last, at(1))), /מ-15:10/, 'שעון ישראל');
});
