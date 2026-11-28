import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrappedSlides, periodLabel } from './wrappedSlides.js';

const w = { points: 42.3, exacts: 9, directions: 30, bets: 50, accuracy: 60, rank: 2, of: 11, exactsBetterThanPct: 82,
  bestTeam: { name: 'ברצלונה', hit: 14, n: 19, pct: 74 }, worstTeam: { name: 'טוטנהאם', hit: 2, n: 11, pct: 18 },
  title: { title: 'מלך התיקו 🤝', line: 'ניחשת 9 תיקו מדויקים - הכי הרבה בליגה' }, vsBot: { won: 7, lost: 3 } };

test('חמישה מסכים כשיש הכל', () => {
  const s = wrappedSlides(w, 'נובמבר 2026-27');
  assert.equal(s.length, 5);
  assert.equal(s[0].big, '9');
  assert.match(s[0].lines[0], /82%/);
  assert.equal(s[1].barTitle, 'ברצלונה');
  assert.equal(s[3].hero, 'מלך התיקו 🤝');
  assert.equal(s[4].big, '7-3');
});

test('בלי קבוצה ובלי מחשב - שלושה מסכים', () => {
  assert.equal(wrappedSlides({ ...w, bestTeam: null, vsBot: null }, 'x').length, 3);
});

test('שם התקופה', () => {
  assert.equal(periodLabel({ season: '2026-27', month: 11 }), 'נובמבר 2026-27');
  assert.equal(periodLabel({ season: '2026-27' }), 'עונת 2026-27');
});
