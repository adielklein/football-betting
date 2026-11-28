import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, icsEventCount } from './calendarIcs.js';

const NOW = Date.parse('2026-11-28T10:00:00Z');
const matches = [
  { _id: 'm1', team1: 'ארסנל', team2: "צ'לסי", fullDate: '2026-11-28T17:30:00Z' },
  { _id: 'm2', team1: 'ליברפול', team2: 'אברטון', fullDate: '2026-11-29T14:00:00Z' },
  { _id: 'm0', team1: 'כבר', team2: 'התחיל', fullDate: '2026-11-28T09:00:00Z' }
];

test('רק משחקים שעוד לא התחילו', () => {
  assert.equal(icsEventCount(buildIcs({ matches, now: NOW })), 2);
});

test('שעה, שעתיים משחק, ותזכורת', () => {
  const ics = buildIcs({ matches: [matches[0]], now: NOW, alarmMin: 30 });
  assert.match(ics, /DTSTART:20261128T173000Z/);
  assert.match(ics, /DTEND:20261128T193000Z/);
  assert.match(ics, /TRIGGER:-PT30M/);
  assert.match(ics, /UID:m1@gamball/);
});

test('ההימור שלי בתיאור, ומי שלא הימר מקבל תזכורת להמר', () => {
  const ics = buildIcs({ matches: [matches[0], matches[1]], bets: { m1: { team1Goals: 2, team2Goals: 1 } }, now: NOW });
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /ההימור שלך: ארסנל 2 - 1 צ'לסי/);
  assert.match(unfolded, /עוד לא הימרת/);
});

test('בלי תזכורת כשבוחרים 0', () => {
  assert.doesNotMatch(buildIcs({ matches: [matches[0]], now: NOW, alarmMin: 0 }), /VALARM/);
});

test('שורות מקופלות ל-75 בתים לכל היותר', () => {
  const ics = buildIcs({ matches, now: NOW, url: 'https://example.com/a-very-long-path/for-testing' });
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});
