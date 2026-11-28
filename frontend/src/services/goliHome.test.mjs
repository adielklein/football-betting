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

test('שלבי הליטוף', () => {
  assert.equal(petStage(1), null);
  assert.equal(petStage(2), null);
  assert.equal(petStage(3), 'tickle');
  assert.equal(petStage(4), null);
  assert.equal(petStage(5), null);
  assert.equal(petStage(6), 'dizzy');
  assert.equal(petStage(7), null);
  assert.equal(petStage(9), 'enough');
});
