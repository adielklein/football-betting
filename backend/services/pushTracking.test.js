const test = require('node:test');
const assert = require('node:assert/strict');
const { sign, verify, trackedFor } = require('./pushTracking');

test('signature checks out only for the same parts', () => {
  const s = sign('click', 'a', 'b');
  assert.equal(verify(s, 'click', 'a', 'b'), true);
  assert.equal(verify(s, 'click', 'a', 'c'), false);
  assert.equal(verify('x', 'click', 'a', 'b'), false);
});

test('tracking data is added only for tracked messages with a public URL', () => {
  const p = { title: 't', data: { nid: 'n1' } };
  delete process.env.RENDER_EXTERNAL_URL;
  assert.equal(trackedFor(p, 'u1'), p);
  process.env.RENDER_EXTERNAL_URL = 'https://api.example.com';
  const t = trackedFor(p, 'u1');
  assert.equal(t.data.uid, 'u1');
  assert.equal(t.data.clickUrl, 'https://api.example.com/api/notifications/click');
  assert.equal(verify(t.data.ct, 'click', 'n1', 'u1'), true);
  assert.equal(trackedFor({ data: {} }, 'u1').data.uid, undefined);
  delete process.env.RENDER_EXTERNAL_URL;
});
