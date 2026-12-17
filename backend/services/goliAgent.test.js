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
    { name: 'delete_match', args: { match: 'M7' } },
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

test('אין כלים לתוצאות וניקוד - הם אוטומטיים', async () => {
  for (const role of ['admin', 'manager']) assert.ok(!toolsFor(role).some((t) => ['set_result', 'calculate_scores'].includes(t.name)));
  const r = await toActions([{ name: 'set_result', args: { match: 'M1', home: 2, away: 1 } }], snap, { role: 'admin', fixtures });
  assert.equal(r.actions.length, 0);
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

test('import_fixtures: רק כינויים מהרשימה של 365, בלי כפילויות', async () => {
  const s2 = { refs: { ...snap.refs, F: {
    F1: { date: '19.12', time: '17:00', team1: 'ארסנל', team2: 'צ\'לסי', team1En: 'Arsenal', team2En: 'Chelsea', ymd: '2026-12-19', leagueId: 'c1', externalId: 1 },
    F2: { date: '20.12', time: '18:30', team1: 'ליברפול', team2: 'אברטון', team1En: 'Liverpool', team2En: 'Everton', ymd: '2026-12-20', leagueId: 'c1', externalId: 2 }
  } } };
  const r = await toActions([
    { name: 'create_week', args: { name: 'סופ"ש 3' } },
    { name: 'import_fixtures', args: { week: 'new', fixtures: ['F2', 'F9', 'F2'] } }
  ], s2, { role: 'manager', fixtures });
  assert.equal(r.actions.length, 2);
  const body = r.actions[1].steps[0].body;
  assert.equal(body.weekId, NEW_WEEK);
  assert.equal(body.matches.length, 1);
  assert.equal(body.matches[0].team1, 'ליברפול');
  assert.equal(body.matches[0].team1En, undefined);
  const bad = await toActions([{ name: 'import_fixtures', args: { week: 'W1', fixtures: ['F7'] } }], s2, { role: 'admin', fixtures });
  assert.deepEqual(bad.dropped, ['import_fixtures']);
});

test('כרטיס על שבוע מראה איזה שבוע זה בדיוק', async () => {
  const s2 = { ...snap, info: { w1: { status: 'טיוטה - עוד לא נפתח להימורים', created: 'ד׳, 16.12, 16:20', matches: 10, sample: ['רומא-יובנטוס', 'מילאן-קומו', 'ליברפול-טוטנהאם'], bets: 0, sameName: 2 } } };
  const r = await toActions([{ name: 'delete_week', args: { week: 'W1' } }], s2, { role: 'admin', fixtures });
  const d = r.actions[0].detail;
  assert.match(d, /נוצר ד׳, 16.12, 16:20/);
  assert.match(d, /10 משחקים: רומא-יובנטוס/);
  assert.match(d, /אף אחד עוד לא הימר/);
  assert.match(d, /יש 2 שבועות בשם/);
  const m = await toActions([{ name: 'delete_match', args: { match: 'M1' } }], { ...snap, refs: { ...snap.refs, M: { M1: { _id: 'm1', weekId: 'w1', team1: 'מכבי', team2: 'הפועל', date: '19.12', time: '20:00' } } } }, { role: 'admin', fixtures });
  assert.match(m.actions[0].detail, /מהשבוע "סופ"ש 2" · 19.12 20:00/);
});

test('פתיחת שבוע עם נוסח הודעה: רק למנהל הראשי, ומוצג בכרטיס', async () => {
  const call = [{ name: 'activate_week', args: { week: 'W1', title: 'גולי מתעורר 😴', body: 'מי שלא מהמר - שוטף כלים' } }];
  const a = await toActions(call, snap, { role: 'admin', fixtures });
  assert.match(a.actions[0].detail, /גולי מתעורר/);
  assert.equal(a.actions[0].steps[0].body.notificationTitle, 'גולי מתעורר 😴');
  assert.equal(a.actions[0].steps[0].body.notificationBody, 'מי שלא מהמר - שוטף כלים');
  const m = await toActions(call, snap, { role: 'manager', fixtures });
  assert.equal(m.actions[0].steps[0].body.notificationTitle, undefined);
  assert.match(m.actions[0].detail, /הודעת הפתיחה הרגילה/);
  assert.ok(toolsFor('admin').find((t) => t.name === 'activate_week').parameters.properties.title);
  assert.ok(!toolsFor('manager').find((t) => t.name === 'activate_week').parameters.properties.title);
});

test('תמונה להודעה: עולה רק כשהמודל ביקש, ורק למנהל הראשי', async () => {
  let uploads = 0;
  const image = async () => { uploads++; return 'https://i.ibb.co/x/pic.jpg'; };
  const a = await toActions([{ name: 'activate_week', args: { week: 'W1', title: 'כותרת', use_image: true } }], snap, { role: 'admin', fixtures, image });
  assert.equal(a.actions[0].image, 'https://i.ibb.co/x/pic.jpg');
  assert.equal(a.actions[0].steps[0].body.imageUrl, 'https://i.ibb.co/x/pic.jpg');
  const p = await toActions([{ name: 'push_all', args: { title: 't', body: 'b', use_image: true } }], snap, { role: 'admin', fixtures, image });
  assert.equal(p.actions[0].steps[0].body.imageUrl, 'https://i.ibb.co/x/pic.jpg');
  const no = await toActions([{ name: 'activate_week', args: { week: 'W1' } }], snap, { role: 'admin', fixtures, image });
  assert.equal(no.actions[0].steps[0].body.imageUrl, undefined);
  const m = await toActions([{ name: 'activate_week', args: { week: 'W1', use_image: true } }], snap, { role: 'manager', fixtures, image });
  assert.equal(m.actions[0].steps[0].body.imageUrl, undefined);
  assert.equal(uploads, 2);
});

test('משתמשים: ערכת נושא, גולי, שם ונעילה - רק למנהל הראשי', async () => {
  const s2 = { ...snap, refs: { ...snap.refs, U: { U1: { _id: 'u1', name: 'רועי', username: 'roi', role: 'player', theme: 'default', avatar: '' } } } };
  const calls = [
    { name: 'set_user_theme', args: { user: 'U1', theme: 'הפועל באר שבע' } },
    { name: 'set_user_avatar', args: { user: 'U1', avatar: 'ישנוני' } },
    { name: 'rename_user', args: { user: 'U1', name: 'רועי ז' } },
    { name: 'lock_user_name', args: { user: 'U1', locked: true } }
  ];
  const r = await toActions(calls, s2, { role: 'admin', fixtures });
  assert.deepStrictEqual(r.actions.map((a) => a.steps[0].path), ['/auth/users/u1/theme', '/auth/users/u1/profile', '/auth/users/u1/profile', '/auth/users/u1']);
  assert.deepStrictEqual(r.actions[0].steps[0].body, { theme: 'hapoel_beer_sheva' });
  assert.deepStrictEqual(r.actions[1].steps[0].body, { avatar: 'sleepy' });
  assert.strictEqual(r.actions[1].avatar, 'sleepy');
  assert.deepStrictEqual(r.actions[3].steps[0].body, { name: 'רועי', username: 'roi', role: 'player', nameLocked: true });

  const m = await toActions(calls, s2, { role: 'manager', fixtures });
  assert.strictEqual(m.actions.length, 0);
  assert.ok(!toolsFor('manager').some((t) => t.name.includes('user')));
});

test('משתמשים: ערכה או גולי שלא קיימים - הערה בלי פעולה; משתמש לא מוכר - נפסל', async () => {
  const s2 = { ...snap, refs: { ...snap.refs, U: { U1: { _id: 'u1', name: 'רועי', username: 'roi' } } } };
  const r = await toActions([
    { name: 'set_user_theme', args: { user: 'U1', theme: 'הפועל קטמון הגליל' } },
    { name: 'set_user_avatar', args: { user: 'U1', avatar: 'דרקון ורוד' } },
    { name: 'set_user_theme', args: { user: 'U9', theme: 'ליברפול' } }
  ], s2, { role: 'admin', fixtures });
  assert.deepStrictEqual(r.actions.map((a) => [a.type, a.steps.length]), [['note', 0], ['note', 0]]);
  assert.deepStrictEqual(r.dropped, ['set_user_theme']);
});

test('שני משתמשים באותו שם פרטי: שואלים, אלא אם נאמר מה מבדיל ביניהם', async () => {
  const U = {
    U1: { _id: 'u1', name: 'רועי זלינסקי', username: 'roiz' },
    U2: { _id: 'u2', name: 'רועי כהן', username: 'roic' },
    U3: { _id: 'u3', name: 'גיא', username: 'guy' }
  };
  const s2 = { ...snap, refs: { ...snap.refs, U } };
  const call = (user, theme = 'ארסנל') => [{ name: 'set_user_theme', args: { user, theme } }];
  const run = (user, said) => toActions(call(user), s2, { role: 'admin', fixtures, said });

  let r = await run('U2', 'תחליף לרועי את הערכה לארסנל');
  assert.strictEqual(r.actions.length, 0);
  assert.match(r.questions[0], /יש 2 משתמשים בשם רועי.*רועי זלינסקי.*רועי כהן/);

  // שם משפחה, עם אות שימוש וטעות כתיב מההקלטה
  for (const said of ['תן לרועי זלינסקי ארסנל', 'ערכה של ארסנל לזלינסקי', 'תן לרועי זילינסקי ארסנל', 'ל-roiz']) {
    r = await run('U1', said);
    assert.strictEqual(r.actions.length, 1, said);
  }
  // המודל בחר את הלא נכון
  r = await run('U2', 'תן לרועי זלינסקי ארסנל');
  assert.strictEqual(r.actions.length, 0);
  // שם פרטי יחיד - בלי שאלה
  r = await run('U3', 'תן לגיא ארסנל');
  assert.strictEqual(r.actions.length, 1);
  // תשובה בהודעה הבאה ("כהן") - ההודעות האחרונות נבדקות יחד
  r = await run('U2', 'תחליף לרועי את הערכה לארסנל\nכהן');
  assert.strictEqual(r.actions.length, 1);
});

test('העתקת שבוע מהליגה הראשית: בדיוק אותם משחקים, בלי מה שכבר התחיל', async () => {
  const future = new Date(Date.now() + 3 * 864e5), past = new Date(Date.now() - 3600e3);
  const X = { X1: { _id: 'mw', name: 'סופ"ש 3', leagueName: 'הליגה הראשית', matches: [
    { team1: 'רומא', team2: 'יובנטוס', date: '19.12', time: '21:45', fullDate: future, leagueId: { _id: 'L1', name: 'סרייה א' }, externalId: '4732584', externalProvider: '365scores', odds: { homeWin: 2.1, draw: 3.2, awayWin: 3.4 } },
    { team1: 'מילאן', team2: 'קומו', date: '19.12', time: '19:00', fullDate: future, leagueId: 'L1', externalId: '4732585', externalProvider: '365scores' },
    { team1: 'הפועל ת"א', team2: 'הפועל חיפה', date: '16.12', time: '15:00', fullDate: past, leagueId: 'L2', externalId: '4739257' }
  ] } };
  const s2 = { ...snap, refs: { ...snap.refs, X } };
  const r = await toActions([
    { name: 'create_week', args: { name: 'סופ"ש 3' } },
    { name: 'copy_main_week', args: { week: 'new', from: 'X1' } }
  ], s2, { role: 'manager', fixtures });
  const c = r.actions[1];
  assert.strictEqual(c.type, 'copy_main_week');
  assert.strictEqual(c.steps[0].body.weekId, NEW_WEEK);
  assert.deepStrictEqual(c.steps[0].body.matches.map((m) => m.externalId), ['4732584', '4732585']);
  assert.deepStrictEqual(c.steps[0].body.matches[0], { team1: 'רומא', team2: 'יובנטוס', date: '19.12', time: '21:45', leagueId: 'L1', externalId: '4732584', externalProvider: '365scores', odds: { homeWin: 2.1, draw: 3.2, awayWin: 3.4 } });
  assert.match(c.detail, /לא הועתקו \(כבר התחילו\): הפועל ת"א - הפועל חיפה/);

  // כינוי שלא קיים (למשל בליגה הראשית עצמה, שאין לה X) - נפסל
  const bad = await toActions([{ name: 'copy_main_week', args: { week: 'W1', from: 'X9' } }], s2, { role: 'manager', fixtures });
  assert.deepStrictEqual(bad.dropped, ['copy_main_week']);
});
