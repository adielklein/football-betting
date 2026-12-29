import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRace, gameLine, stepSeconds, finalCards, raceMonths, dayText, ptsText } from './monthRace.js';

const race = {
  players: [{ id: 'a', name: 'אבי' }, { id: 'b', name: 'בני' }, { id: 'c', name: 'גיל' }, { id: 'd', name: 'דן' }],
  games: [
    { s1: 1, s2: 0, pts: [[0, 3], [1, 1]], exact: [0] },
    { s1: 2, s2: 2, pts: [[2, 3.4], [1, 3.4]], exact: [1, 2] },
    { s1: 0, s2: 0, pts: [[2, 1]], exact: [] }
  ]
};

test('ניקוד מצטבר, מקומות עם תיקו, ופודיום', () => {
  const d = prepareRace(race, 'c');
  assert.deepEqual(d.cum[2], [0, 0, 3.4, 4.4]);
  assert.deepEqual(d.line, [3, 2, 1]); // 4.4 מול 4.4: חולקים את המקום הראשון
  assert.deepEqual(d.place[3], [3, 1, 1, 4]);
  assert.deepEqual(d.podium, [2, 1, 0]); // בתיקו אני למעלה
  assert.deepEqual(finalCards(d).map((c) => c.value), ['3 ← 1', '1', '4.4']);
});

test('מי שלא במרוץ רואה אותו בלי שורה משלו', () => {
  const d = prepareRace(race, 'x');
  assert.equal(d.me, -1);
  assert.deepEqual(finalCards(d), []);
  assert.equal(gameLine(d, 0).text, 'בול: אבי');
});

test('השורה מתחת לתוצאה', () => {
  const d = prepareRace(race, 'c');
  assert.deepEqual(gameLine(d, 1), { text: '🎯 בול שלך! 3.4 נק׳', gold: true });
  assert.equal(gameLine(d, 2).text, 'כיוון שלך, נקודה');
  assert.equal(ptsText(2), '2 נק׳');
});

test('ריק - אין מרוץ; ומשך סביר לכל מספר משחקים', () => {
  assert.equal(prepareRace(null, 'a'), null);
  assert.equal(prepareRace({ players: [], games: [] }, 'a'), null);
  for (const n of [1, 10, 24, 56, 80]) assert.ok(stepSeconds(n) * n <= 24.1, String(n));
});

test('חודשי העונה האחרונה בלבד, ותאריך לפי ישראל', () => {
  const w = (month, season, day, active = true) => ({ month, season, active, createdAt: `2026-${day}` });
  assert.deepEqual(raceMonths([w(12, '2026-27', '12-01'), w(11, '2026-27', '11-01'), w(12, '2026-27', '12-20'), w(5, '2025-26', '05-01'), w(1, '2026-27', '12-30', false)]).map((p) => p.month), [11, 12]);
  assert.equal(dayText('2026-12-29T23:30:00Z'), '30 בדצמבר');
});
