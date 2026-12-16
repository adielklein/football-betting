const test = require('node:test');
const assert = require('node:assert');
const { toActions, toolsFor, NEW_WEEK } = require('./goliAgent');

const snap = {
  refs: {
    W: { W1: { _id: 'w1', name: 'סופ"ש 2', month: 12, season: '2026-27' } },
    M: { M1: { _id: 'm1', team1: 'מכבי', team2: 'הפועל' } },
    C: { C1: { _id: 'c1', name: 'פרמיירליג', scores365CompetitionId: 7 }, C2: { _id: 'c2', name: 'בלי 365' } }
  }
};
const fixtures = async () => [
  { date: '19.12', time: '17:00', team1: 'ארסנל', team2: 'צ\'לסי', team1En: 'Arsenal', team2En: 'Chelsea', leagueId: 'c1' },
  { date: '20.12', time: '18:30', team1: 'ליברפול', team2: 'אברטון', team1En: 'Liverpool', team2En: 'Everton', leagueId: 'c1' }
];

test('מנהל זוטר לא מקבל את הכלים של המנהל הראשי', () => {
  assert.ok(toolsFor('admin').some((t) => t.name === 'push_all'));
  assert.ok(!toolsFor('manager').some((t) => t.name === 'push_all'));
});

test('הצעה לכלי של מנהל ראשי ממנהל זוטר - נפסלת', async () => {
  const r = await toActions([{ name: 'push_all', args: { title: 'x', body: 'y' } }], snap, { role: 'manager', fixtures });
  assert.equal(r.actions.length, 0);
  assert.deepEqual(r.dropped, ['push_all']);
  const a = await toActions([{ name: 'push_all', args: { title: 'x', body: 'y' } }], snap, { role: 'admin', fixtures });
  assert.equal(a.actions[0].steps[0].path, '/notifications/send-to-all');
});

test('כינוי שלא בתמונת המצב (או מזהה גולמי של ליגה אחרת) - נפסל', async () => {
  const r = await toActions([
    { name: 'delete_week', args: { week: 'W9' } },
    { name: 'delete_week', args: { week: '64f0c0ffee0000000000abcd' } },
    { name: 'set_result', args: { match: 'M7', home: 1, away: 0 } },
    { name: 'import_matches', args: { week: 'W1', competitions: ['C2'], from: '2026-12-18', to: '2026-12-21' } }
  ], snap, { role: 'admin', fixtures });
  assert.equal(r.actions.length, 0);
  assert.equal(r.dropped.length, 4);
});

test('פתיחת שבוע + ייבוא אליו באותה תשובה', async () => {
  const r = await toActions([
    { name: 'create_week', args: { name: 'סופ"ש 3' } },
    { name: 'import_matches', args: { week: 'new', competitions: ['C1'], from: '2026-12-18', to: '2026-12-21', teams: ['ארסנל'] } }
  ], snap, { role: 'manager', fixtures });
  assert.equal(r.actions.length, 2);
  assert.equal(r.actions[0].steps[0].saveAs, 'newWeek');
  const imp = r.actions[1].steps[0];
  assert.equal(imp.path, '/matches/bulk');
  assert.equal(imp.body.weekId, NEW_WEEK);
  assert.equal(imp.body.matches.length, 1);
  assert.equal(imp.body.matches[0].team1En, undefined);
});

test('"new" בלי שבוע חדש באותה תשובה - נפסל', async () => {
  const r = await toActions([{ name: 'import_matches', args: { week: 'new', competitions: ['C1'], from: '2026-12-18', to: '2026-12-21' } }], snap, { role: 'admin', fixtures });
  assert.equal(r.actions.length, 0);
});

test('תוצאה לא הגיונית - נפסלת; תקינה - הופכת לבקשה לנתיב התוצאות', async () => {
  const bad = await toActions([{ name: 'set_result', args: { match: 'M1', home: -1, away: 2 } }], snap, { role: 'manager', fixtures });
  assert.equal(bad.actions.length, 0);
  const ok = await toActions([{ name: 'set_result', args: { match: 'M1', home: 2, away: 1 } }], snap, { role: 'manager', fixtures });
  assert.deepEqual(ok.actions[0].steps[0], { method: 'PATCH', path: '/matches/m1/result', body: { team1Goals: 2, team2Goals: 1 } });
});

test('מחיקות מסומנות כמסוכנות', async () => {
  const r = await toActions([{ name: 'delete_match', args: { match: 'M1' } }], snap, { role: 'manager', fixtures });
  assert.equal(r.actions[0].danger, true);
});

test('שם עם תו זר במקום גרשיים - מתוקן', () => {
  const { cleanName } = require('./goliAgent');
  assert.equal(cleanName('סופ้ש 1'), 'סופ"ש 1');
  assert.equal(cleanName('ליגת האלופות - גומלין'), 'ליגת האלופות - גומלין');
});
