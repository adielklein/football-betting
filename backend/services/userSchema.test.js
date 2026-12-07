const test = require('node:test');
const assert = require('node:assert');
const User = require('../models/User');

// כל מתג בהגדרות ההתראות חייב להיות שדה בתוך pushSettings. שדה שנשמט
// מחוץ לבלוק נמחק בשמירה בלי שגיאה, והמתג "לא נשמר" אצל המשתמש
test('every push toggle is a pushSettings field', () => {
  for (const key of ['exactScoreAlerts', 'goalAlerts', 'redCardAlerts', 'matchStartAlerts', 'matchEndAlerts', 'lateDramaAlerts']) {
    assert.ok(User.schema.path(`pushSettings.${key}`), `missing pushSettings.${key}`);
  }
});
