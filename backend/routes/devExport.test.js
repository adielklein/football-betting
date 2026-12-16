const { test } = require('node:test');
const assert = require('node:assert/strict');

test('dev export key: staging only, long key, exact match', () => {
  process.env.APP_ENV = 'staging';
  process.env.DEV_READ_KEY = 'k'.repeat(32);
  delete require.cache[require.resolve('../services/environment')];
  delete require.cache[require.resolve('./devExport')];
  const { keyOk } = require('./devExport');
  assert.equal(keyOk('k'.repeat(32)), true);
  assert.equal(keyOk('k'.repeat(31)), false);
  assert.equal(keyOk(undefined), false);
  process.env.DEV_READ_KEY = 'short';
  assert.equal(keyOk('short'), false);
  delete process.env.APP_ENV;
  delete process.env.DEV_READ_KEY;
});
