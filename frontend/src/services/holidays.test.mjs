import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holidayOn, HOLIDAYS } from './holidays.js';

const at = (s) => new Date(`${s}T12:00:00`);

test('חנוכה 2026: מהנר הראשון ועד היום השמיני', () => {
  assert.equal(holidayOn(at('2026-12-03')), null);
  assert.equal(holidayOn(at('2026-12-04')).key, 'hanukkah');
  assert.equal(holidayOn(at('2026-12-12')).key, 'hanukkah');
  assert.equal(holidayOn(at('2026-12-13')), null);
});

test('חנוכה שעובר שנה אזרחית - סילבסטר גובר רק ב-31.12 וב-1.1', () => {
  assert.equal(holidayOn(at('2027-12-30')).key, 'hanukkah');
  assert.equal(holidayOn(at('2027-12-31')).key, 'newyear');
  assert.equal(holidayOn(at('2028-01-01')).key, 'newyear');
});

test('סילבסטר: אותו מזהה לשני הימים, לפי השנה החדשה', () => {
  assert.equal(holidayOn(at('2026-12-31')).id, 'newyear-2027');
  assert.equal(holidayOn(at('2027-01-01')).id, 'newyear-2027');
});

test('ערב החג נכלל', () => {
  assert.equal(holidayOn(at('2027-04-21')).key, 'pesach');
  assert.equal(holidayOn(at('2027-10-01')).key, 'roshhashana');
  assert.equal(holidayOn(at('2027-05-11')).key, 'atzmaut');
});

test('לכל חג יש ברכה', () => {
  for (const k of ['hanukkah', 'purim', 'pesach', 'atzmaut', 'lagbaomer', 'shavuot', 'roshhashana', 'newyear']) {
    assert.ok(HOLIDAYS[k].title && HOLIDAYS[k].sub, k);
  }
});
