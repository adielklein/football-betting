// התראה אישית מוצגת באפליקציה רק לנמענים שלה; התראה לכולם - לכולם
const test = require('node:test');
const assert = require('node:assert');
const sift = require('sift').default || require('sift');
const mongoose = require('mongoose');
const { visibleTo } = require('./inAppVisibility');
const InAppNotification = require('../models/InAppNotification');

const A = new mongoose.Types.ObjectId();
const B = new mongoose.Types.ObjectId();
const broadcast = new InAppNotification({ title: 't', body: 'b' }).toObject();
const personal = new InAppNotification({ title: 't', body: 'b', recipients: [A] }).toObject();
const sees = (doc, uid) => [doc].filter(sift(visibleTo(uid))).length === 1;

test('התראה לכולם נשמרת בלי שדה נמענים ומוצגת לכל אחד', () => {
  assert.equal(broadcast.recipients, undefined);
  assert.ok(sees(broadcast, A));
  assert.ok(sees(broadcast, B));
  assert.ok(sees(broadcast, undefined));
});

test('התראה אישית - רק לנמען', () => {
  assert.ok(sees(personal, A));
  assert.ok(!sees(personal, B));
  assert.ok(!sees(personal, undefined));
});

test('הנמענים של ההתראה מ-7.12 הם שני המשתמשים מהלוג', () => {
  const { KNOWN } = require('./inAppRepair');
  assert.equal(KNOWN[0].recipients.length, 2);
});
