const test = require('node:test');
const assert = require('node:assert');
const { buildWrapped } = require('./wrapped');

const users = [{ _id: 'me', name: 'אני', role: 'player' }, { _id: 'dan', name: 'דני', role: 'player' }, { _id: 'bot', name: 'McCannkey', role: 'bot' }];
const M = (id, w, t1, t2, r1, r2, odds) => ({ _id: id, weekId: w, team1: t1, team2: t2, result: { team1Goals: r1, team2Goals: r2 }, odds });
const matches = [
  M('1', 'w1', 'ארסנל', "צ'לסי", 1, 1), M('2', 'w1', 'ארסנל', 'ליברפול', 2, 2), M('3', 'w2', 'ארסנל', 'לידס', 0, 0),
  M('4', 'w2', 'ליברפול', 'אברטון', 3, 0, { homeWin: 1.5, draw: 4, awayWin: 6 }), M('5', 'w2', 'לידס', 'ליברפול', 1, 2, { homeWin: 1.4, draw: 4, awayWin: 3.5 })
];
const B = (u, m, a, b) => ({ userId: u, matchId: m, prediction: { team1Goals: a, team2Goals: b } });
const bets = [
  B('me', '1', 1, 1), B('me', '2', 2, 2), B('me', '3', 0, 0), B('me', '4', 0, 1), B('me', '5', 0, 1),
  B('dan', '1', 2, 0), B('dan', '2', 1, 1), B('dan', '3', 1, 0), B('dan', '4', 2, 0), B('dan', '5', 2, 0),
  B('bot', '1', 1, 0), B('bot', '3', 1, 0), B('bot', '4', 2, 0)
];

test('לא הימר בתקופה - אין סיכום', () => {
  assert.strictEqual(buildWrapped({ matches, bets, users, userId: 'nobody' }), null);
});

test('בולים, מקום, אחוזון, קבוצה, תואר ומאזן מול המחשב', () => {
  const w = buildWrapped({ matches, bets, users, userId: 'me' });
  assert.strictEqual(w.exacts, 3);
  assert.strictEqual(w.rank, 1);
  assert.strictEqual(w.of, 2);
  assert.strictEqual(w.exactsBetterThanPct, 100);
  assert.strictEqual(w.bestTeam.name, 'ארסנל');
  assert.strictEqual(w.bestTeam.pct, 100);
  assert.strictEqual(w.title.title, 'כתר התיקו 🤝');
  assert.match(w.title.line, /3 תיקו מדויקים/);
  assert.deepStrictEqual(w.vsBot, { won: 2, lost: 0 });
});

test('הצייד: כיוון נכון על יחס 3+', () => {
  const w = buildWrapped({ matches, bets, users, userId: 'me' });
  // משחק 5: ליברפול ניצחה בחוץ ביחס 3.5 וניחשתי 0-1
  assert.ok(w.directions >= 4);
});
