const { test } = require('node:test');
const assert = require('node:assert/strict');
const { windows, weekFacts, ruleSuggestions, nextNumber, seasonOf, kindOf, holidayIn } = require('./weekNaming');

const PL = { name: 'פרמייר ליג', order: 1 };
const UCL = { name: 'ליגת האלופות', region: 'אירופה', order: 5 };
const CUPL = { name: 'גביע המדינה', order: 3 };
const fx = (iso, round) => ({ kickoffIso: iso, round });

test('season runs August to July', () => {
  assert.equal(seasonOf('2026-12-16'), '2026-27');
  assert.equal(seasonOf('2027-05-01'), '2026-27');
  assert.equal(seasonOf('2027-08-10'), '2027-28');
});

test('next window by weekday', () => {
  assert.deepEqual(windows('2026-12-14')[0], { kind: 'midweek', from: '2026-12-15', to: '2026-12-17' }); // Monday
  assert.deepEqual(windows('2026-12-16')[0], { kind: 'midweek', from: '2026-12-16', to: '2026-12-17' }); // Wednesday
  assert.deepEqual(windows('2026-12-19')[0], { kind: 'weekend', from: '2026-12-19', to: '2026-12-21' }); // Saturday
  assert.equal(windows('2026-12-16')[1].kind, 'weekend');
});

test('competition kinds', () => {
  assert.equal(kindOf(UCL), 'europe');
  assert.equal(kindOf(CUPL), 'cup');
  assert.equal(kindOf({ name: 'מוקדמות המונדיאל', type: 'national' }), 'national');
  assert.equal(kindOf(PL), 'league');
});

test('numbering continues per base and season', () => {
  const h = [{ name: 'סופ"ש 1', season: '2026-27' }, { name: 'סופ״ש 2', season: '2026-27' }, { name: 'סופ"ש 9', season: '2025-26' }];
  assert.equal(nextNumber(h, 'סופ"ש', '2026-27'), 3);
  assert.equal(nextNumber(h, 'אמצע שבוע', '2026-27'), 1);
});

test('midweek with Champions League is named after it', () => {
  const facts = weekFacts({ from: '2026-12-15', to: '2026-12-17', fixturesByLeague: [
    { league: UCL, fixtures: [fx('2026-12-15T20:00:00Z', 'שלב הליגה 6'), fx('2026-12-16T20:00:00Z', 'שלב הליגה 6')] }
  ] });
  assert.equal(facts.dayKind, 'midweek');
  const names = ruleSuggestions(facts, []).map((s) => s.name);
  assert.equal(names[0], 'ליגת האלופות - שלב הליגה 6');
  assert.ok(names.includes('אמצע שבוע 1'));
});

test('weekend continues the admin numbering and offers the league round', () => {
  const facts = weekFacts({ from: '2026-12-18', to: '2026-12-21', fixturesByLeague: [
    { league: PL, fixtures: [fx('2026-12-19T15:00:00Z', 'מחזור 17'), fx('2026-12-20T16:30:00Z', 'מחזור 17')] }
  ] });
  assert.equal(facts.dayKind, 'weekend');
  const names = ruleSuggestions(facts, [{ name: 'סופ"ש 2', season: '2026-27', createdAt: '2026-12-11' }]).map((s) => s.name);
  assert.equal(names[0], 'סופ"ש 3');
  assert.ok(names.includes('מחזור 17'));
});

test('holiday and Boxing Day', () => {
  assert.equal(holidayIn('2026-12-05', '2026-12-07'), 'חנוכה');
  assert.equal(holidayIn('2026-12-26', '2026-12-28'), 'בוקסינג דיי');
  assert.equal(holidayIn('2026-11-01', '2026-11-02'), null);
});

test('a weekend base does not continue on a midweek', () => {
  const facts = weekFacts({ from: '2026-12-15', to: '2026-12-17', fixturesByLeague: [] });
  const names = ruleSuggestions(facts, [{ name: 'סופ"ש 2', season: '2026-27', createdAt: '2026-12-11' }]).map((s) => s.name);
  assert.ok(!names.includes('סופ"ש 3'));
  assert.equal(names[0], 'אמצע שבוע 1');
});
