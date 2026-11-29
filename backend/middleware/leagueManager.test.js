const test = require('node:test');
const assert = require('node:assert/strict');
const Membership = require('../models/Membership');
const { requireLeagueManager } = require('./leagueManager');

const L1 = '0000000000000000000000a1', L2 = '0000000000000000000000a2';
// מנהל בליגה L1 בלבד
Membership.findOne = (q) => ({ lean: async () => (String(q.privateLeagueId) === L1 && String(q.userId) === 'u1' && q.role === 'manager' ? { role: 'manager' } : null) });

const run = async (user, leagueId) => {
  const req = { headers: {}, authUser: user, body: {}, query: {} };
  let status = 200, passed = false;
  const res = { status: (s) => { status = s; return res; }, json: () => res, set: () => res };
  await requireLeagueManager(async () => leagueId)(req, res, () => { passed = true; });
  return { passed, status, req };
};

test('מנהל ראשי עובר תמיד', async () => {
  const r = await run({ _id: 'a', role: 'admin', name: 'x' }, L2);
  assert.equal(r.passed, true);
});

test('מנהל זוטר עובר בליגה שלו, והפעולה נרשמת על שמו', async () => {
  const r = await run({ _id: 'u1', role: 'player' }, L1);
  assert.equal(r.passed, true);
  assert.equal(String(r.req.managerLeagueId), L1);
  assert.equal(r.req.body.adminId, 'u1');
});

test('מנהל זוטר נחסם בליגה אחרת', async () => {
  const r = await run({ _id: 'u1', role: 'player' }, L2);
  assert.equal(r.passed, false);
  assert.equal(r.status, 403);
});

test('שחקן רגיל נחסם', async () => {
  const r = await run({ _id: 'u2', role: 'player' }, L1);
  assert.equal(r.passed, false);
  assert.equal(r.status, 403);
});

test('משאב שלא נמצא - 404', async () => {
  const r = await run({ _id: 'u1', role: 'player' }, null);
  assert.equal(r.status, 404);
});

test('בלי התחברות - 401', async () => {
  const r = await run(null, L1);
  assert.equal(r.status, 401);
});
