const test = require('node:test');
const assert = require('node:assert');
const { clientIp, hasOperator } = require('./requestGuard');

test('clientIp: X-Forwarded-For מזויף לא קובע', () => {
  const socket = { remoteAddress: '10.0.0.1' };
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '9.9.9.9' }, socket }), '10.0.0.1');
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '9.9.9.9', 'cf-connecting-ip': '5.5.5.5' }, socket }), '5.5.5.5');
});

test('hasOperator: אופרטור בכל עומק נדחה, טקסט רגיל עובר', () => {
  assert.equal(hasOperator({ season: { $ne: 'x' } }), true);
  assert.equal(hasOperator({ a: [{ b: { $gt: '' } }] }), true);
  assert.equal(hasOperator(JSON.parse('{"__proto__":{"x":1}}')), true);
  assert.equal(hasOperator({ title: 'פרס של $100', list: [1, null, 'a'] }), false);
  assert.equal(hasOperator(undefined), false);
});
