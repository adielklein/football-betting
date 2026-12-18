const test = require('node:test');
const assert = require('node:assert');
const jobs = require('./agentJobs');

test('agentJobs: בקשה ממשיכה, נאספת רק על ידי אותו משתמש', () => {
  jobs.reset();
  assert.strictEqual(jobs.start('bad id!', 'u1'), null);
  const j = jobs.start('rid-12345678', 'u1');
  j.steps.push({ type: 'step', text: 'אוסף' });
  assert.deepStrictEqual(jobs.view(j), { status: 'running', steps: [{ type: 'step', text: 'אוסף' }] });
  assert.strictEqual(jobs.get('rid-12345678', 'u2'), null);
  j.payload = { reply: 'שלום' }; j.status = 'done';
  assert.deepStrictEqual(jobs.view(jobs.get('rid-12345678', 'u1')).reply, { reply: 'שלום' });
});

test('agentJobs: עצירה, בקשה תקועה וניקוי ישנות', () => {
  jobs.reset();
  const j = jobs.start('rid-abcdefgh', 'u1');
  assert.strictEqual(jobs.cancel('rid-abcdefgh', 'u2'), false);
  assert.strictEqual(jobs.cancel('rid-abcdefgh', 'u1'), true);
  assert.strictEqual(j.cancelled, true);
  assert.strictEqual(jobs.view(j).status, 'cancelled');
  const k = jobs.start('rid-stuck000', 'u1');
  assert.strictEqual(jobs.view(k, k.at + 4 * 60 * 1000).status, 'error');
  jobs.sweep(Date.now() + jobs.TTL_MS + 1);
  assert.strictEqual(jobs.get('rid-stuck000', 'u1'), null);
});
