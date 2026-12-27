const test = require('node:test');
const assert = require('node:assert');
const { hidePassword } = require('./passwordPurge');

test('hidePassword: הסיסמה מוסתרת בכרטיס משתמש חדש בלבד, ופעם שנייה לא משנה', () => {
  const a = { type: 'create_user', detail: 'שם משתמש: dana\nסיסמה: 12 34\nיצטרף לליגה "X"' };
  const once = hidePassword(a);
  assert.equal(once, 'שם משתמש: dana\nסיסמה: ••••\nיצטרף לליגה "X"');
  assert.equal(hidePassword({ ...a, detail: once }), once);
  assert.equal(hidePassword({ type: 'push_all', detail: 'סיסמה: x' }), 'סיסמה: x');
  assert.equal(hidePassword({ type: 'note' }), undefined);
});

test('אין שדה סיסמה קריאה במודל', () => {
  assert.equal(require('../models/User').schema.path('passwordPlain'), undefined);
});
