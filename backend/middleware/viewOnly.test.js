const test = require('node:test');
const assert = require('node:assert');
const { blockViewOnly } = require('./requireAdmin');

const run = (req) => {
  let status = 200; let body = null; let passed = false; const headers = {};
  const res = { set: (k, v) => { headers[k] = v; }, status: (s) => { status = s; return { json: (b) => { body = b; } }; } };
  blockViewOnly(req, res, () => { passed = true; });
  return { status, body, passed, headers };
};

test('צפייה כמשתמש: קריאה עוברת, כל שינוי נחסם', () => {
  const viewAs = { _id: 'a1' };
  assert.equal(run({ method: 'GET', viewAs }).passed, true);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const r = run({ method, viewAs });
    assert.equal(r.passed, false, method);
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'VIEW_ONLY');
    assert.equal(r.headers['X-View-Only'], '1');
  }
});

test('בלי צפייה - לא נוגע בכלום', () => {
  assert.equal(run({ method: 'POST' }).passed, true);
});
