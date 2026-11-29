import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeLine, petStage } from './goliHome.js';

test('כמה נשאר למלא', () => {
  assert.equal(homeLine({ saved: 0, total: 5 }), 'יאללה, מתחילים? 👀');
  assert.equal(homeLine({ saved: 2, total: 5 }), 'עוד 3 ✍️');
  assert.equal(homeLine({ saved: 4, total: 5 }), 'עוד אחד! 👀');
  assert.equal(homeLine({ saved: 5, total: 5 }), 'הכל מוכן! 🎉');
});

test('בשעה האחרונה - דחוף, אבל לא כשהכל כבר מולא', () => {
  assert.equal(homeLine({ saved: 1, total: 3, urgent: true }), 'מהר, זה נסגר! ⏰');
  assert.equal(homeLine({ saved: 3, total: 3, urgent: true }), 'הכל מוכן! 🎉');
});

test('בלי משחקים - בלי משפט', () => {
  assert.equal(homeLine({ saved: 0, total: 0 }), null);
});

test('שלבי הליטוף - כל 5 נגיעות', () => {
  for (const n of [1, 2, 3, 4, 6, 7, 9, 11, 14, 16, 19]) assert.equal(petStage(n), null, String(n));
  assert.equal(petStage(5), 'tickle');
  assert.equal(petStage(10), 'laugh');
  assert.equal(petStage(15), 'dizzy');
  assert.equal(petStage(20), 'enough');
  assert.equal(petStage(25), null);
});
