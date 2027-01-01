const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// כל קובץ נתיבים נטען באמת. ייבוא חסר מפיל את כל השרת בעלייה, ובדיקות
// שלא טוענות את הקובץ לא רואות את זה
// מפתחות זמניים לבדיקה: בלעדיהם שירות ההתראות מסרב להיטען
const keys = require('web-push').generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || keys.publicKey;
process.env.VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || keys.privateKey;
process.env.VAPID_EMAIL = process.env.VAPID_EMAIL || 'mailto:test@example.com';

test('כל קבצי הנתיבים נטענים', () => {
  for (const f of fs.readdirSync(__dirname).filter((x) => x.endsWith('.js') && !x.endsWith('.test.js'))) {
    assert.doesNotThrow(() => require(path.join(__dirname, f)), f);
  }
});
