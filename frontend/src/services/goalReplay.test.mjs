import test from 'node:test';
import assert from 'node:assert/strict';
import { goalText, betLine, missingGoals } from './goalReplay.js';

test('טקסט הכפתור', () => {
  assert.equal(goalText({ minute: "60'", scorer: { name: 'אנטווי' } }), "60' אנטווי");
  assert.equal(goalText({ minute: "90+5'", scorer: { name: 'כהן' }, own: true }), "90+5' כהן (עצמי)");
  assert.equal(goalText({ minute: "8'", scorer: { name: 'לוי' }, kind: 'pen' }), "8' לוי (פנדל)");
});

test('ההימור מול התוצאה אחרי הגול', () => {
  const p = { team1Goals: 2, team2Goals: 0 };
  assert.match(betLine(p, [2, 0]).text, /בול/);
  assert.match(betLine(p, [1, 0]).text, /^✓/);
  assert.equal(betLine(p, [1, 1]).text, 'לא בכיוון');
  assert.equal(betLine(null, [1, 0]), null);
});

test('חסר שידור: רק במשחק מהשעות האחרונות', () => {
  const m = { _id: 'a', externalId: '365_1', fullDate: new Date().toISOString() }, live = { a: { team1Goals: 1, team2Goals: 0 } };
  assert.equal(missingGoals([m], live, {}), true);
  assert.equal(missingGoals([m], live, { a: { goals: [{}] } }), false);
  assert.equal(missingGoals([{ ...m, fullDate: '2026-01-01' }], live, {}), false);
  assert.equal(missingGoals([{ ...m, externalId: null }], live, {}), false);
});

test('צבעי תלבושת: שתי קבוצות דומות נבדלות, והשוער שונה משתיהן', async () => {
  const { replayKits, keeperKit, gap } = await import('../three/replay/kit.js');
  for (const [a, b] of [['#c8102e', '#d01030'], ['#ffffff', '#f4f4f4'], ['#111111', '#1c1c1c'], ['#ffd200', '#c8102e']]) {
    const k = replayKits({ team1: { color: a }, team2: { color: b } }), g = keeperKit(k);
    assert.ok(gap(k[0].shirt, k[1].shirt) >= 90, `${a} ${b}`);
    assert.ok(k.every((x) => gap(x.shirt, g.shirt) > 90));
    assert.ok(k.every((x) => gap(x.num, x.shirt) > 90));
  }
  assert.ok(replayKits(null)[0].shirt);
});
