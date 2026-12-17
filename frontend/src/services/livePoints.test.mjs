import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPoints, goalLine, liveMood, goalsLine } from './livePoints.js';

const odds = { homeWin: 1.9, draw: 3.6, awayWin: 4.1 };
test('בול עם יחסים = יחס × 2/3', () => assert.equal(matchPoints({ team1Goals: 2, team2Goals: 1 }, { team1Goals: 2, team2Goals: 1 }, odds), 1.3));
test('כיוון עם יחסים = יחס / 3', () => assert.equal(matchPoints({ team1Goals: 3, team2Goals: 1 }, { team1Goals: 1, team2Goals: 0 }, odds), 0.6));
test('בלי יחסים: 3 / 1 / 0', () => {
  assert.equal(matchPoints({ team1Goals: 1, team2Goals: 1 }, { team1Goals: 1, team2Goals: 1 }), 3);
  assert.equal(matchPoints({ team1Goals: 2, team2Goals: 2 }, { team1Goals: 0, team2Goals: 0 }), 1);
  assert.equal(matchPoints({ team1Goals: 2, team2Goals: 0 }, { team1Goals: 0, team2Goals: 2 }), 0);
});
test('בלי ניחוש - אין ניקוד', () => assert.equal(matchPoints(null, { team1Goals: 1, team2Goals: 0 }), null));
test('גולי: בול חוגג, החמצה עצוב', () => {
  assert.equal(goalLine({ scorer: 'ארסנל', status: 'exact' }).mood, 'celebrate');
  assert.equal(goalLine({ scorer: 'ארסנל', status: 'miss' }).mood, 'sad');
});

test('גול עם שם היריבה', () => {
  assert.equal(goalLine({ scorer: 'ארסנל', other: "צ'לסי", status: 'exact' }).text, "גול לארסנל (מול צ'לסי)! ההימור שלך על בול 🎯");
});

test('גולי של כמה משחקים במקביל: בול אחד מספיק לחגיגה', () => {
  assert.deepEqual(liveMood(['exact', 'exact', 'direction']).line, '2 בולים ואחד בכיוון כרגע');
  assert.equal(liveMood(['exact', 'miss']).mood, 'celebrate');
  assert.equal(liveMood(['direction', 'miss']).mood, 'idle');
  assert.equal(liveMood(['direction', 'miss']).line, 'משחק אחד בכיוון כרגע');
  assert.equal(liveMood(['miss', 'miss']).mood, 'sad');
  assert.equal(liveMood(['miss', 'miss']).line, 'כרגע אף הימור לא בכיוון');
});

test('כמה גולים יחד - הודעה אחת', () => {
  const g = goalsLine([{ scorer: 'ארסנל', status: 'exact' }, { scorer: 'סיטי', status: 'exact' }, { scorer: 'פולהאם', status: 'direction' }]);
  assert.equal(g.text, '3 גולים במשחקים שלך! 🎯 ארסנל, סיטי · 👍 פולהאם');
  assert.equal(g.mood, 'celebrate');
  assert.equal(goalsLine([{ scorer: 'א', status: 'miss' }, { scorer: 'ב', status: 'miss' }]).mood, 'sad');
  assert.equal(goalsLine([{ scorer: 'ארסנל', other: 'צ\'לסי', status: 'exact' }]).text, "גול לארסנל (מול צ'לסי)! ההימור שלך על בול 🎯");
});

test('ו- לפני מספר', () => {
  assert.equal(liveMood(['exact', 'exact', 'direction', 'direction', 'direction']).line, '2 בולים ו-3 בכיוון כרגע');
});

// כללי ליגה מיוחדים - כמו calculateBetPoints בשרת
const RULES = { boost: { multiplier: 2 }, bigExact: { minGoals: 5, points: 4 } };
const sc = (a, b) => ({ team1Goals: a, team2Goals: b });
test('כללים: בול במשחק 5+ שערים = 4, ובוסט מכפיל', () => {
  assert.equal(matchPoints(sc(3, 2), sc(3, 2), null, { rules: RULES }), 4);
  assert.equal(matchPoints(sc(3, 2), sc(3, 2), null, { rules: RULES, boost: true }), 8);
  assert.equal(matchPoints(sc(2, 1), sc(2, 1), null, { rules: RULES }), 3);
  assert.equal(matchPoints(sc(1, 0), sc(2, 0), null, { rules: RULES, boost: true }), 2);
  assert.equal(matchPoints(sc(3, 2), sc(3, 2), odds, { rules: RULES }), 1.3);
  assert.equal(matchPoints(sc(3, 2), sc(3, 2), null, { rules: null, boost: true }), 3);
});
