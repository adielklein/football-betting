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

test('תוצאות וניקוד: רק למנהל הראשי, תיקון הוא עם אישור נוסף ובלי התראות', async () => {
  assert.ok(!toolsFor('manager').some((t) => /result|scores|sync/.test(t.name)));
  const call = [{ name: 'set_match_result', args: { match: 'M1', home: 2, away: 1 } }];
  assert.deepEqual((await toActions(call, snap, { role: 'manager', fixtures })).dropped, ['set_match_result']);
  const fresh = (await toActions(call, { ...snap, refs: { ...snap.refs, M: { M1: { _id: 'm1', weekId: 'w1', team1: 'מכבי', team2: 'הפועל' } } } }, { role: 'admin', fixtures })).actions[0];
  assert.deepEqual(fresh.steps.map((x) => x.path), ['/matches/m1/result', '/scores/calculate/w1']);
  assert.equal(fresh.steps[1].body.matchId, 'm1');
  const fix = (await toActions(call, { ...snap, refs: { ...snap.refs, M: { M1: { _id: 'm1', weekId: 'w1', team1: 'מכבי', team2: 'הפועל', result: { team1Goals: 0, team2Goals: 0 } } } } }, { role: 'admin', fixtures })).actions[0];
  assert.ok(fix.danger); assert.deepEqual(fix.steps[1].body, {});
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

// ── כלים חדשים: הימור לשחקן, משתמש חדש, החרגה, פושים, הגדרות ליגה, גרפים ──
const snap2 = {
  leagueId: 'L1', leagueName: 'הליגה', memberIds: ['u1', 'u2'],
  refs: {
    W: { W1: { _id: 'w1', name: 'סופ"ש 2', month: 12, season: '2026-27' } },
    M: {
      M1: { _id: 'm1', weekId: 'w1', team1: 'מכבי', team2: 'הפועל' },
      M2: { _id: 'm2', weekId: 'w1', team1: 'ארסנל', team2: 'צ\'לסי', result: { team1Goals: 2, team2Goals: 0 } }
    },
    C: {}, F: {}, X: {},
    U: { U1: { _id: 'u1', name: 'דנה', username: 'dana', role: 'player' }, U2: { _id: 'u2', name: 'רועי', username: 'roy', role: 'player' } }
  }
};

test('set_bet: הימור לשחקן, ואם המשחק נגמר - גם חישוב ניקוד מחדש', async () => {
  const Bet = require('../models/Bet');
  const orig = Bet.findOne;
  Bet.findOne = () => ({ lean: async () => ({ prediction: { team1Goals: 1, team2Goals: 1 } }) });
  try {
    const r = await toActions([
      { name: 'set_bet', args: { user: 'U1', match: 'M1', home: 2, away: 1 } },
      { name: 'set_bet', args: { user: 'U2', match: 'M2', home: 2, away: 0 } },
      { name: 'set_bet', args: { user: 'U1', match: 'M1', home: -1, away: 1 } }
    ], snap2, { role: 'admin', fixtures });
    assert.equal(r.actions.length, 2);
    assert.deepEqual(r.actions[0].steps, [{ method: 'POST', path: '/bets', body: { userId: 'u1', matchId: 'm1', weekId: 'w1', team1Goals: 2, team2Goals: 1 } }]);
    assert.match(r.actions[0].detail, /עכשיו: 1-1/);
    assert.equal(r.actions[1].steps[1].path, '/scores/calculate/w1');
    const m = await toActions([{ name: 'set_bet', args: { user: 'U1', match: 'M1', home: 1, away: 0 } }], snap2, { role: 'manager', fixtures });
    assert.equal(m.actions.length, 0);
  } finally { Bet.findOne = orig; }
});

test('create_user: משתמש חדש מצטרף לליגה, ושם תפוס מקבל הערה', async () => {
  const r = await toActions([
    { name: 'create_user', args: { name: 'יוסי', username: 'Yossi K' } },
    { name: 'create_user', args: { name: 'דנה 2', username: 'dana' } }
  ], snap2, { role: 'admin', fixtures, me: 'a1' });
  const s = r.actions[0].steps[0];
  assert.equal(s.path, '/auth/users');
  assert.equal(s.body.username, 'yossik');
  assert.equal(s.body.privateLeagueId, 'L1');
  assert.equal(s.body.adminId, 'a1');
  assert.match(s.body.password, /^[a-z2-9]{8}$/);
  // סיסמה קצרה מדי שהמנהל ביקש מוחלפת, והכרטיס אומר את זה
  const short = await toActions([{ name: "create_user", args: { name: "גל", username: "gal9", password: "1234" } }], snap2, { role: "admin", fixtures, me: "a1" });
  assert.notEqual(short.actions[0].steps[0].body.password, "1234");
  assert.match(short.actions[0].detail, /קצרה מ-6/);
  assert.equal(r.actions[1].type, 'note');
});

test('exclude_player: החרגה והחזרה לחודש', async () => {
  const r = await toActions([
    { name: 'exclude_player', args: { user: 'U1', month: 11 } },
    { name: 'exclude_player', args: { user: 'U2', exclude: false, month: 11 } }
  ], snap2, { role: 'admin', fixtures });
  assert.equal(r.actions[0].steps[0].method, 'POST');
  assert.equal(r.actions[0].steps[0].body.month, 11);
  assert.equal(r.actions[1].steps[0].method, 'DELETE');
});

test('confirm_payments: כרטיס אחד לכל הממתינים, לפי המסד ולא לפי המודל', async () => {
  const payments = async () => [{ userId: 'u1', name: 'דנה', status: 'pending' }, { userId: 'u2', name: 'רון', status: 'pending' }, { userId: 'u3', name: 'גיא', status: 'paid' }];
  const go = async (args, role = 'admin') => toActions([{ name: 'confirm_payments', args: { month: '2026-12', ...args } }], snap2, { role, fixtures, payments });
  const all = await go({ all_pending: true });
  assert.equal(all.actions.length, 1);
  assert.deepEqual(all.actions[0].steps, ['u1', 'u2'].map((id) => ({ method: 'PUT', path: `/payments/league/L1/${id}`, body: { status: 'paid', month: '2026-12' } })));
  assert.match(all.actions[0].title, /דצמבר 2026 \(2 שחקנים\)/);
  assert.deepEqual((await go({ all_pending: true, except: ['U1'] })).actions[0].steps.map((s) => s.path), ['/payments/league/L1/u2']);
  assert.deepEqual((await go({ all_pending: true, except: ['U99'] })).dropped, ['confirm_payments']);
  assert.equal((await go({ users: ['U1'] })).actions[0].steps.length, 1);
  const c = await go({ users: ['U1'], cancel: true });
  assert.ok(c.actions[0].danger); assert.equal(c.actions[0].steps[0].body.status, 'none');
  assert.deepEqual((await go({ all_pending: true }, 'manager')).dropped, ['confirm_payments']);
  assert.equal((await toActions([{ name: 'confirm_payments', args: { all_pending: true } }], snap2, { role: 'admin', fixtures, payments: async () => [] })).actions[0].type, 'note');
});

test('פושים: בלי תמונה - הכרטיס מציע להוסיף אחת', async () => {
  const r = await toActions([
    { name: 'push_users', args: { users: ['U1'], title: 'היי', body: 'תהמרי' } },
    { name: 'push_league', args: { title: 'היי', body: 'כולם' } },
    { name: 'push_test', args: {} }
  ], snap2, { role: 'admin', fixtures, me: 'a1' });
  assert.deepEqual(r.actions[0].steps[0].body.userIds, ['u1']);
  assert.ok(r.actions[0].askImage);
  assert.deepEqual(r.actions[1].steps[0].body.userIds, ['u1', 'u2']);
  assert.deepEqual(r.actions[2].steps[0], { method: 'POST', path: '/notifications/test', body: { userId: 'a1' } });
});

test('set_league_settings: רק מה שביקשו משתנה, בגבולות', async () => {
  const r = await toActions([{ name: 'set_league_settings', args: { boost: true, boost_multiplier: 3, big_exact_min_goals: 6, big_exact_points: 99 } }], snap2, { role: 'manager', fixtures });
  assert.deepEqual(r.actions[0].steps[0], { method: 'PATCH', path: '/private-leagues/L1', body: { rules: { boost: { enabled: true, multiplier: 3 }, bigExact: { minGoals: 6 } } } });
});

test('show_chart ו-query_data: גרף נאסף, קריאה לא הופכת להצעה', async () => {
  const r = await toActions([
    { name: 'query_data', args: { collection: 'bets', op: 'count' } },
    { name: 'show_chart', args: { title: 'ניקוד', kind: 'bar', labels: ['א', 'ב'], series: [{ name: 'נק', values: [3, 'x'] }] } },
    { name: 'show_chart', args: { title: 'שבור', kind: 'radar', labels: ['א'], series: [{ values: [1] }] } }
  ], snap2, { role: 'admin', fixtures });
  assert.equal(r.actions.length, 0);
  assert.equal(r.charts.length, 1);
  assert.deepEqual(r.charts[0].series[0].values, [3, 0]);
});

test('שם אחד שמוכל בשני ("גיא יריב" / "גיא יריב אדמין"): התשובה מתקבלת, בלי לולאה', async () => {
  const s = { ...snap2, refs: { ...snap2.refs, U: { U1: { _id: 'g1', name: 'גיא יריב', username: 'Guy_yariv', role: 'player' }, U2: { _id: 'g2', name: 'גיא יריב אדמין', username: 'Guyyad', role: 'player' } } } };
  const go = (user, said, asked) => toActions([{ name: 'exclude_player', args: { user, month: 12 } }], s, { role: 'admin', fixtures, said, asked });
  assert.equal((await go('U1', 'תחריג את גיא')).questions.length, 1);
  assert.equal((await go('U1', 'תחריג את גיא יריב')).actions.length, 1);
  assert.equal((await go('U2', 'תחריג את גיא יריב')).questions.length, 1); // המודל בחר את הלא נכון - שואלים
  assert.equal((await go('U1', 'תחריג את גיא\nגיא יריב הרגיל, לא האדמין')).actions.length, 1);
  assert.equal((await go('U2', 'תחריג את גיא\nגיא יריב הרגיל, לא האדמין')).actions.length, 0);
  assert.equal((await go('U2', 'תחריג את גיא יריב אדמין')).actions.length, 1);
  const q = (await go('U1', 'תחריג את גיא')).questions[0];
  const r = await go('U1', 'תחריג את גיא\nהרגיל, לא אדמין', q);
  assert.equal(r.questions.length, 0); assert.match(r.actions[0].detail, /@Guy_yariv/);
  assert.equal((await go('U1', 'הראשון', q)).actions.length, 1);
});

test('המקום בטבלה מופיע בכרטיס הייבוא, ולא נשלח לשרת עם המשחק', async () => {
  const list = async () => [{ date: '02.01', time: '17:00', team1: 'ארסנל', team2: "צ'לסי", place1: 1, place2: 5, leagueId: 'c1' }, { date: '02.01', time: '19:00', team1: 'א', team2: 'ב', place1: null, place2: null, leagueId: 'c1' }];
  const a = (await toActions([{ name: 'import_matches', args: { week: 'W1', competitions: ['C1'], from: '2027-01-01', to: '2027-01-03' } }], snap, { role: 'admin', fixtures: list })).actions[0];
  assert.match(a.detail, /ארסנל \(מקום 1\) - צ'לסי \(מקום 5\)/); assert.match(a.detail, /א - ב$/);
  assert.ok(a.steps[0].body.matches.every((m) => !('place1' in m) && !('place2' in m)));
});

test('תזכורת למי שלא הימר: גם למנהל זוטר, בדיוק כמו הכפתור, עם שמות וטקסט קבוע', async () => {
  const betting = { weekId: 'w1', weekName: 'סופ"ש 2', openMatches: 3, players: 4, missing: [{ name: 'נועה', missing: 3, canNotify: true }, { name: 'רון', missing: 1, canNotify: true }, { name: 'גיא', missing: 3, canNotify: false }], complete: [{ name: 'דני' }] };
  const go = (args, b) => toActions([{ name: 'nudge_players', args }], { ...snap, betting: b }, { role: 'manager', fixtures });
  for (const args of [{ week: 'W1' }, {}]) {
    const [a] = (await go(args, betting)).actions;
    assert.deepEqual(a.steps, [{ method: 'POST', path: '/notifications/nudge/w1', body: { allOpen: true } }]);
    assert.match(a.detail, /תישלח ל-2: נועה, רון/);
    assert.match(a.detail, /לא תגיע[^\n]*גיא/);
    assert.match(a.detail, /עוד לא סיימת להמר/);
  }
  const [done] = (await go({}, { ...betting, missing: [] })).actions;
  assert.equal(done.type, 'note');
  assert.equal(done.steps.length, 0);
  assert.deepEqual((await go({}, null)).dropped, ['nudge_players']);
  const [wait] = (await go({}, { ...betting, nudgeNextAt: new Date('2027-01-01T13:10:00Z') })).actions;
  assert.equal(wait.steps.length, 0);
  assert.match(wait.detail, /15:10/);
});

test('תמונת המצב: מי לא הימר, כמה חסר, ומי בלי התראות', () => {
  const { bettingText } = require('./goliAgent');
  const t = bettingText({ weekName: 'סופ"ש 2', openMatches: 3, players: 3, missing: [{ name: 'נועה', missing: 3, canNotify: false }, { name: 'רון', missing: 1, canNotify: true }], complete: [{ name: 'דני' }] }, 'W1');
  assert.match(t, /נועה: לא הימר בכלל · בלי התראות/);
  assert.match(t, /רון: הימר על 2 מתוך 3/);
  assert.match(t, /סיימו: דני/);
  assert.match(bettingText(null), /אין כרגע שבוע פתוח/);
});
