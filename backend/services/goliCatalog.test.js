const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// goliCatalog.json הוא עותק של רשימות האפליקציה - אם נוספה ערכה או דמות,
// צריך להריץ: node tools/buildGoliCatalog.js
test('רשימת הערכות והדמויות של רובוגול מעודכנת מול האפליקציה', (t) => {
  if (!fs.existsSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'avatars.js'))) return t.skip('אין תיקיית frontend');
  const { readFrontend } = require('../tools/buildGoliCatalog');
  assert.deepStrictEqual(require('./goliCatalog.json'), readFrontend());
});
