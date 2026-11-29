const test = require('node:test');
const assert = require('node:assert/strict');
const { isLate, outcome, dramaFor, dramaText } = require('./lateDrama');

test('מהדקה ה-90, כולל תוספת זמן', () => {
  assert.equal(isLate("90'"), true);
  assert.equal(isLate("90+3'"), true);
  assert.equal(isLate("94'"), true);
  assert.equal(isLate("89'"), false);
  assert.equal(isLate('מחצית'), false);
  assert.equal(isLate(null), false);
});

test('מצב הימור: בול / כיוון / פספוס', () => {
  const p = { team1Goals: 2, team2Goals: 1 };
  assert.equal(outcome(p, { team1Goals: 2, team2Goals: 1 }), 2);
  assert.equal(outcome(p, { team1Goals: 1, team2Goals: 0 }), 1);
  assert.equal(outcome(p, { team1Goals: 1, team2Goals: 1 }), 0);
});

test('הצלה: מתיקו לניצחון כשהימרתי ניצחון', () => {
  const d = dramaFor({ team1Goals: 2, team2Goals: 1 }, { team1Goals: 1, team2Goals: 1 }, { team1Goals: 2, team2Goals: 1 });
  assert.deepEqual(d, { kind: 'win', from: 0, to: 2 });
});

test('שבר: הימרתי תיקו, גול בדקה ה-90', () => {
  const d = dramaFor({ team1Goals: 1, team2Goals: 1 }, { team1Goals: 1, team2Goals: 1 }, { team1Goals: 1, team2Goals: 2 });
  assert.deepEqual(d, { kind: 'loss', from: 2, to: 0 });
});

test('גול שלא שינה את מצב ההימור - בלי התראה', () => {
  assert.equal(dramaFor({ team1Goals: 3, team2Goals: 0 }, { team1Goals: 1, team2Goals: 0 }, { team1Goals: 2, team2Goals: 0 }), null);
});

test('טקסט עם התוצאה', () => {
  const t = dramaText({ kind: 'loss', to: 0 }, { team1: 'ארסנל', team2: "צ'לסי" }, { team1Goals: 1, team2Goals: 2 }, 0);
  assert.ok(t.title && t.body.includes("ארסנל 1-2 צ'לסי"));
});
