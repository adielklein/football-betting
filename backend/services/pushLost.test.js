const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');

// User.find מזויף: שני מנהלים
const fakeUser = { find: () => ({ lean: async () => [{ _id: 'a1' }, { _id: 'a2' }] }) };
const origLoad = Module._load;
Module._load = function (req, parent, ...rest) {
  if (req === '../models/User' && parent && /pushLost\.js$/.test(parent.filename)) return fakeUser;
  return origLoad.call(this, req, parent, ...rest);
};
const { alertAdmins, resetAlerts, THROTTLE_MS } = require('./pushLost');

test('alertAdmins: התראה למנהלים, פעם ב-12 שעות לשחקן', async () => {
  resetAlerts();
  const sent = [];
  const send = async (ids, title, body, data) => sent.push({ ids, title, body, data });
  const omer = { _id: 'u1', name: 'עומר', role: 'player', pushSettings: { lostCount: 3 } };
  assert.strictEqual(await alertAdmins(omer, { send, now: 1000 }), true);
  assert.deepStrictEqual(sent[0].ids, ['a1', 'a2']);
  assert.match(sent[0].title, /עומר לא מקבל התראות/);
  assert.match(sent[0].body, /פעם 3/);
  assert.strictEqual(await alertAdmins(omer, { send, now: 1000 + THROTTLE_MS - 1 }), false);
  assert.strictEqual(await alertAdmins(omer, { send, now: 1000 + THROTTLE_MS + 1 }), true);
  assert.strictEqual(sent.length, 2);
});

test('alertAdmins: לא על מנהלים ולא על הבוט', async () => {
  resetAlerts();
  const send = async () => { throw new Error('should not send'); };
  assert.strictEqual(await alertAdmins({ _id: 'x', name: 'מנהל', role: 'admin' }, { send }), false);
  assert.strictEqual(await alertAdmins({ _id: 'y', name: 'בוט', role: 'bot' }, { send }), false);
});
