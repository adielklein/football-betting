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
  assert.deepEqual(windows('2026-12-13')[0], { kind: 'midweek', from: '2026-12-15', to: '2026-12-17' }); // Sunday
  assert.deepEqual(windows('2026-12-15')[0], { kind: 'midweek', from: '2026-12-15', to: '2026-12-17' }); // Tuesday
  assert.deepEqual(windows('2026-12-16')[0], { kind: 'weekend', from: '2026-12-18', to: '2026-12-21' }); // Wednesday
  assert.deepEqual(windows('2026-12-17')[0], { kind: 'weekend', from: '2026-12-18', to: '2026-12-21' }); // Thursday
  assert.deepEqual(windows('2026-12-19')[0], { kind: 'weekend', from: '2026-12-19', to: '2026-12-21' }); // Saturday
  assert.equal(windows('2026-12-16')[1].kind, 'midweek');
  assert.equal(windows('2026-12-14')[1].kind, 'weekend');
});

test('competition kinds', () => {
  assert.equal(kindOf(UCL), 'europe');
  assert.equal(kindOf(CUPL), 'cup');
  assert.equal(kindOf({ name: 'מוקדמות המונדיאל', type: 'national' }), 'national');
  assert.equal(kindOf(PL), 'league');
});

test('numbering restarts every month, spelling variants count as one', () => {
  const h = [{ name: 'סופ"ש 1', season: '2026-27', month: 12 }, { name: 'סופ״ש 2', season: '2026-27', month: 12 },
    { name: 'סופש 4', season: '2026-27', month: 11 }, { name: 'סופ"ש 9', season: '2025-26', month: 12 }];
  assert.equal(nextNumber(h, 'סופ"ש', '2026-27', 12), 3);
  assert.equal(nextNumber(h, 'סופ"ש', '2026-27', 1), 1);
  assert.equal(nextNumber(h, 'אמצע שבוע', '2026-27', 12), 1);
});

test('midweek with Champions League is named after it', () => {
  const facts = weekFacts({ from: '2026-12-15', to: '2026-12-17', fixturesByLeague: [
    { league: UCL, fixtures: [fx('2026-12-15T20:00:00Z', 'מחזור 6'), fx('2026-12-16T20:00:00Z', 'מחזור 6')] }
  ] });
  assert.equal(facts.dayKind, 'midweek');
  const names = ruleSuggestions(facts, []).map((s) => s.name);
  assert.equal(names[0], 'ליגת האלופות מחזור 6');
  assert.ok(names.includes('אמצע שבוע 1'));
});

test('weekend continues the month numbering', () => {
  const facts = weekFacts({ from: '2026-12-18', to: '2026-12-21', fixturesByLeague: [
    { league: PL, fixtures: [fx('2026-12-19T15:00:00Z', 'מחזור 17'), fx('2026-12-20T16:30:00Z', 'מחזור 17')] }
  ] });
  assert.equal(facts.dayKind, 'weekend');
  const names = ruleSuggestions(facts, [{ name: 'סופ"ש 2', season: '2026-27', month: 12, createdAt: '2026-12-11' }]).map((s) => s.name);
  assert.equal(names[0], 'סופ"ש 3');
});

test('Champions League knockouts: stage name, second leg', () => {
  const ko = (leg) => weekFacts({ from: '2026-03-10', to: '2026-03-11', fixturesByLeague: [
    { league: UCL, fixtures: [{ kickoffIso: '2026-03-10T20:00:00Z', round: 'שמינית גמר', stage: 'שמינית גמר', leg }] }
  ] });
  assert.equal(ruleSuggestions(ko(1), [])[0].name, 'שמינית גמר ליגת האלופות');
  assert.equal(ruleSuggestions(ko(2), [])[0].name, 'גומלין שמינית גמר ליגת האלופות');
});

test('Europa League leads only in its final', () => {
  const EL = { name: 'הליגה האירופית', region: 'אירופה' };
  const f = (stage) => weekFacts({ from: '2026-05-19', to: '2026-05-20', fixturesByLeague: [
    { league: EL, fixtures: [{ kickoffIso: '2026-05-20T19:00:00Z', round: stage, stage }] }
  ] });
  assert.equal(ruleSuggestions(f('גמר'), [])[0].name, 'גמר הליגה האירופית');
  assert.equal(ruleSuggestions(f('מחזור 3'), [])[0].name, 'אמצע שבוע 1');
});

test('national break and season end', () => {
  const NAT = { name: 'ליגת האומות', type: 'national' };
  const f = weekFacts({ from: '2026-11-12', to: '2026-11-14', fixturesByLeague: [
    { league: NAT, fixtures: Array.from({ length: 6 }, () => ({ kickoffIso: '2026-11-13T19:45:00Z' })) }
  ] });
  assert.equal(ruleSuggestions(f, [{ name: 'פגרת נבחרות 1', season: '2026-27', month: 11 }])[0].name, 'פגרת נבחרות 2');
  const end = weekFacts({ from: '2027-05-27', to: '2027-05-30', fixturesByLeague: [] });
  assert.equal(ruleSuggestions(end, [])[0].name, 'סוף עונת 26/27');
});

test('old styles and season-end names are not continued', () => {
  const facts = weekFacts({ from: '2026-12-18', to: '2026-12-21', fixturesByLeague: [] });
  const names = ruleSuggestions(facts, [{ name: 'סוף עונת 25/26', createdAt: '2026-05-25' }, { name: 'ינואר 3', createdAt: '2026-01-09' }]).map((s) => s.name);
  assert.ok(!names.some((n) => /עונת|ינואר/.test(n)));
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
