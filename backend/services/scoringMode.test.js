const test = require('node:test');
const assert = require('node:assert');
const { scoringResult, isExtraTime, isLateFor } = require('./scoringMode');

test('90 דקות: התוצאה של 90 נספרת, ההארכה נשמרת לתצוגה', () => {
  const r = scoringResult({ team1Goals: 1, team2Goals: 1, finalScore: { team1Goals: 2, team2Goals: 1 } }, '90');
  assert.deepEqual([r.team1Goals, r.team2Goals], [1, 1]);
  assert.equal(r.finalScore.team1Goals, 2);
  assert.equal(r.regulation, undefined);
});

test('משחק מלא: התוצאה אחרי הארכה נספרת, 90 נשמרת בצד', () => {
  const r = scoringResult({ team1Goals: 1, team2Goals: 1, finalScore: { team1Goals: 2, team2Goals: 1, penalties: { team1: 4, team2: 3 } } }, 'full');
  assert.deepEqual([r.team1Goals, r.team2Goals], [2, 1]);
  assert.deepEqual(r.regulation, { team1Goals: 1, team2Goals: 1 });
});

test('משחק מלא בלי הארכה - כרגיל', () => {
  const r = scoringResult({ team1Goals: 3, team2Goals: 0 }, 'full');
  assert.deepEqual([r.team1Goals, r.team2Goals, r.regulation], [3, 0, undefined]);
});

test('זיהוי הארכה', () => {
  assert.equal(isExtraTime('', "90+4'"), false);
  assert.equal(isExtraTime('', "88'"), false);
  assert.equal(isExtraTime('', "97'"), true);
  assert.equal(isExtraTime('הפסקה לפני הארכה', ''), true);
  assert.equal(isExtraTime('Extra Time', "92'"), true);
  assert.equal(isExtraTime('פנדלים', ''), true);
});

test('גול מאוחר לדרמה', () => {
  assert.equal(isLateFor('90', "90+3'", false), true);
  assert.equal(isLateFor('90', "89'", false), false);
  assert.equal(isLateFor('90', "105'", true), false);
  assert.equal(isLateFor('90', "119'", true), false);
  assert.equal(isLateFor('full', "119'", true), true);
  assert.equal(isLateFor('full', "100'", true), false);
  assert.equal(isLateFor('full', "90+2'", false), true);
});

test('בהארכה במצב 90: התוצאה החיה היא של 90 הדקות, האמיתית ב-actual', () => {
  const { applyRegulation } = require('./scoringMode');
  const games = [{ matchId: 'm1', extraTime: true, team1Goals: 2, team2Goals: 1 }, { matchId: 'm2', extraTime: false, team1Goals: 0, team2Goals: 0 }];
  const matches = [{ _id: 'm1', liveSnapshot: { team1Goals: 2, team2Goals: 1, reg1: 1, reg2: 1 } }, { _id: 'm2', liveSnapshot: {} }];
  const out = applyRegulation(games, matches, '90');
  assert.deepEqual([out[0].team1Goals, out[0].team2Goals, out[0].actual.team1Goals], [1, 1, 2]);
  assert.equal(out[1], games[1]);
  assert.equal(applyRegulation(games, matches, 'full')[0].team1Goals, 2);
  // עוד לא נשמר reg (אין גול בהארכה): התוצאה האחרונה שנשמרה
  const out2 = applyRegulation([{ matchId: 'm1', extraTime: true, team1Goals: 1, team2Goals: 1 }], [{ _id: 'm1', liveSnapshot: { team1Goals: 1, team2Goals: 1 } }], '90');
  assert.deepEqual([out2[0].team1Goals, out2[0].team2Goals], [1, 1]);
});
