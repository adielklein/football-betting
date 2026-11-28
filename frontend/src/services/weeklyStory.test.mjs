import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeeklyStory } from './weeklyStory.js';

const U = (id, name, role = 'player') => ({ _id: id, name, role });
const me = U('me', 'אני'), dan = U('dan', 'דני'), bot = U('bot', 'McCannkey', 'bot');
const M = (id, r1, r2, odds) => ({ _id: id, team1: `בית${id}`, team2: `חוץ${id}`, result: { team1Goals: r1, team2Goals: r2 }, odds });
const m1 = M('1', 2, 1, { homeWin: 1.9, draw: 3.6, awayWin: 4.1 });
const m2 = M('2', 3, 2, null);
const bet = (u, m, a, b, points) => ({ userId: u, matchId: m, prediction: { team1Goals: a, team2Goals: b }, points });

test('לא הימר - אין סיפור', () => {
  assert.equal(buildWeeklyStory({ bets: [bet(dan, m1, 1, 0, 0.6)], userId: 'me' }), null);
});

test('מסכים: סיכום, הכי טוב, פספוס, טבלה', () => {
  const s = buildWeeklyStory({
    weekName: 'סופ"ש 3', userId: 'me',
    bets: [bet(me, m1, 2, 1, 1.3), bet(me, m2, 3, 1, 1), bet(dan, m1, 1, 0, 0.6), bet(dan, m2, 3, 2, 3), bet(bot, m1, 1, 1, 0)]
  });
  assert.deepEqual(s.slides.map((x) => x.kind), ['total', 'best', 'miss', 'rank']);
  assert.equal(s.mine, 2.3);
  assert.equal(s.rank, 2);
  const best = s.slides[1];
  assert.equal(best.score, '2-1');
  assert.equal(best.sub, 'הניחוש היחיד בליגה שפגע בול!');
  const miss = s.slides[2];
  assert.equal(miss.guess, '3-1');
  assert.equal(miss.result, '3-2');
  assert.match(miss.note, /2 נקודות/); // בול בלי יחסים = 3, קיבל 1
  assert.match(s.slides[3].lines.join(' '), /בראש השבוע: דני עם 3.6 נקודות/);
  assert.match(s.slides[3].lines.join(' '), /ניצחת את המחשב/);
});

test('שבוע בלי נקודות - בלי "הכי טוב", ניחום', () => {
  const s = buildWeeklyStory({ userId: 'me', bets: [bet(me, m1, 0, 2, 0), bet(dan, m1, 2, 1, 1.3)] });
  assert.equal(s.slides[0].title, 'שבוע קשה...');
  assert.ok(!s.slides.some((x) => x.kind === 'best'));
});
