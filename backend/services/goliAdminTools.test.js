const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { toActions, toolsFor } = require('./goliAgent');
const { TOOLS } = require('./goliAdminTools');
const { hidePassword } = require('./passwordPurge');

const id = (n) => String(n).padStart(24, 'a');
const snap = {
  leagueId: id(1), leagueName: 'הליגה', isMain: true, memberIds: [id(11)],
  refs: {
    W: { W1: { _id: id(2), name: 'סופ"ש 1', month: 12, season: '2026-27' } },
    M: { M1: { _id: id(3), weekId: id(2), team1: 'א', team2: 'ב', date: '25.12', time: '20:00', result: { team1Goals: 1, team2Goals: 0 }, odds: { homeWin: 2, draw: 3, awayWin: 4 } } },
    C: { C1: { _id: id(4), name: 'פרמיירליג', scores365CompetitionId: 7 } },
    U: { U1: { _id: id(11), name: 'דנה', username: 'dana', role: 'player' }, U2: { _id: id(12), name: 'רון', username: 'ron', role: 'player' }, U3: { _id: id(13), name: 'אדמין', username: 'adm', role: 'admin' } },
    L: { L1: { _id: id(1), name: 'הליגה', isMain: true }, L2: { _id: id(21), name: 'חברים' }, L3: { _id: id(22), name: 'ישנה', deletedAt: new Date() } }
  }
};
const lookup = { memberRole: async (l, u) => (u === id(11) ? 'manager' : null), errors: async (ids) => ids.map(() => ({ message: 'קרסה', screen: 'betting' })), competition365: async (n) => (n === 98 ? { name: 'קיימת', active: false } : null) };
const run = (name, args, more = {}) => toActions([{ name, args }], more.snap || snap, { role: 'admin', me: id(13), lookup: { ...lookup, ...more.lookup }, find365: async () => [{ id: 99, name: 'ליגה א' }], fixtures: async () => [] });
const SAMPLES = {
  add_match: { week: 'W1', competition: 'C1', team1: 'ג', team2: 'ד', date: '2026-12-31', time: '20:00' }, edit_match: { match: 'M1', time: '21:00', odds_home: 1.8 },
  set_match_result: { match: 'M1', home: 2, away: 2 }, clear_match_result: { match: 'M1' }, sync_week: { week: 'W1', what: 'results' }, recalculate_scores: { week: 'W1' }, move_week: { week: 'W1', month: 11 },
  delete_user: { user: 'U1' }, reset_password: { user: 'U1' }, set_username: { user: 'U1', username: 'dana2' }, set_user_role: { user: 'U1', role: 'admin' }, set_user_alerts: { user: 'U1', goals: false },
  league_member: { user: 'U2', action: 'add' }, edit_league: { name: 'חדשה', new_invite: true }, create_league: { name: 'ליגה' }, delete_league: { league: 'L2', action: 'delete' },
  league_creation_rules: { mode: 'all', grace_days: 10 }, allow_league_creator: { user: 'U1', allow: true }, pay_reminder: { enabled: true, send_now: true },
  edit_competition: { competition: 'C1', active: false }, add_competition: { name: 'ליגה א', key: 'liga-a', search: 'ליגה א' }, delete_competition: { competition: 'C1' }, resolve_error: { ids: [id(31)] }
};

// כל הנתיבים שבאמת קיימים בשרת
const MOUNT = { auth: 'auth', weeks: 'weeks', matches: 'matches', scores: 'scores', leagues: 'leagues', external: 'external', payments: 'payments', privateLeagues: 'private-leagues', notifications: 'notifications', exclusions: 'exclusions' };
const routes = Object.entries(MOUNT).flatMap(([file, base]) => [...fs.readFileSync(path.join(__dirname, '../routes', `${file}.js`), 'utf8').matchAll(/router\.(post|put|patch|delete)\('([^']+)'/g)].map((m) => [m[1].toUpperCase(), `/${base}${m[2] === '/' ? '' : m[2]}`]))
  .concat([...fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8').matchAll(/app\.(post|put|patch|delete)\('\/api([^']+)'/g)].map((m) => [m[1].toUpperCase(), m[2]]));
const exists = (s) => routes.some(([m, p]) => m === s.method && new RegExp(`^${p.replace(/:\w+/g, '[^/]+')}$`).test(s.path));

test('לכל כלי יש כרטיס עובד, וכל נתיב בו קיים בשרת', async () => {
  for (const t of TOOLS) {
    assert.ok(SAMPLES[t.name], `חסרה דוגמה ל-${t.name}`);
    const r = await run(t.name, SAMPLES[t.name]);
    assert.equal(r.actions.length, 1, `${t.name}: ${JSON.stringify(r)}`);
    assert.ok(r.actions[0].steps.length && r.actions[0].title, t.name);
    for (const s of r.actions[0].steps) assert.ok(exists(s), `${t.name}: ${s.method} ${s.path}`);
  }
});

test('מנהל ליגה לא מקבל אף אחד מהכלים האלה', async () => {
  const mine = new Set(toolsFor('manager').map((t) => t.name));
  for (const t of TOOLS) {
    assert.ok(!mine.has(t.name));
    assert.deepEqual((await toActions([{ name: t.name, args: SAMPLES[t.name] }], snap, { role: 'manager', fixtures: async () => [] })).dropped, [t.name]);
  }
});

test('פעולות שאי אפשר לבטל דורשות אישור נוסף', async () => {
  for (const n of ['delete_user', 'set_user_role', 'clear_match_result', 'delete_league', 'delete_competition']) assert.ok((await run(n, SAMPLES[n])).actions[0].danger, n);
  assert.ok((await run('delete_league', { league: 'L3', action: 'purge' })).actions[0].danger);
  assert.ok((await run('league_member', { user: 'U1', action: 'remove' })).actions[0].danger);
});

test('הגנות: מנהלים, הליגה הראשית, החשבון של עצמי, וערכים שגויים', async () => {
  for (const [n, a] of [['delete_user', { user: 'U3' }], ['reset_password', { user: 'U3' }], ['set_user_role', { user: 'U3', role: 'player' }], ['delete_league', { league: 'L1', action: 'delete' }], ['delete_league', { league: 'L2', action: 'purge' }], ['set_username', { user: 'U1', username: 'ron' }]]) {
    const r = await run(n, a); assert.equal(r.actions[0].type, 'note', n); assert.equal(r.actions[0].steps.length, 0);
  }
  for (const [n, a] of [['set_match_result', { match: 'M9', home: 1, away: 1 }], ['set_match_result', { match: 'M1', home: 2, away: 1, final_home: 1, final_away: 1 }], ['edit_match', { match: 'M1', date: '2026-13-40' }], ['edit_match', { match: 'M1' }], ['edit_league', { pay_link: 'http://x.com' }], ['edit_league', { active: false }], ['resolve_error', { ids: ['../x'] }], ['delete_league', { action: 'delete' }], ['pay_reminder', { hour: 3 }]]) {
    const r = await run(n, a); assert.deepEqual([r.actions.length, r.dropped], [0, [n]], JSON.stringify([n, a]));
  }
});

test('חברות בליגה: צירוף לא מוריד מנהל לשחקן, וביטול מינוי לא מצרף זר', async () => {
  for (const [user, action] of [['U1', 'add'], ['U1', 'make_manager'], ['U2', 'remove_manager'], ['U2', 'remove']]) {
    const a = (await run('league_member', { user, action, league: 'L2' })).actions[0];
    assert.equal(a.type, 'note', `${user} ${action}`); assert.equal(a.steps.length, 0);
  }
  assert.deepEqual((await run('league_member', { user: 'U1', action: 'remove_manager', league: 'L2' })).actions[0].steps[0].body, { role: 'player' });
});

test('הכרטיס אומר מה הכפתור עושה, וקישור תשלום דורש אישור נוסף', async () => {
  assert.equal((await run('set_user_role', SAMPLES.set_user_role)).actions[0].button, 'למנות');
  const pay = (await run('edit_league', { pay_link: 'https://bit.example/x' })).actions[0];
  assert.ok(pay.danger && pay.detail.includes('https://bit.example/x') && pay.button);
  assert.match((await run('resolve_error', SAMPLES.resolve_error)).actions[0].detail, /קרסה/);
  // רק השדה שהשתנה, כדי שכרטיס ישן לא ידרוס שם שהתחלף בינתיים
  assert.deepEqual((await run('set_username', SAMPLES.set_username)).actions[0].steps[0].body, { username: 'dana2' });
});

test('תוצאה למשחק שעוד לא התחיל - לא מוצעת; עדכון תוצאות מעביר את מה שהתעדכן לחישוב', async () => {
  const later = { ...snap, refs: { ...snap.refs, M: { M1: { ...snap.refs.M.M1, result: undefined, fullDate: new Date(Date.now() + 36e5) } } } };
  assert.equal((await run('set_match_result', SAMPLES.set_match_result, { snap: later })).actions[0].type, 'note');
  const s = (await run('sync_week', SAMPLES.sync_week)).actions[0].steps;
  assert.equal(s[0].carry, 'updatedMatchIds'); assert.equal(s[1].body.matchIds, '{{updatedMatchIds}}');
});

test('סיסמה חדשה מוצגת בכרטיס ולא נשמרת בשיחה', async () => {
  const a = (await run('reset_password', { user: 'U1' })).actions[0];
  const pw = a.steps[0].body.newPassword;
  assert.ok(pw.length >= 6 && a.detail.includes(pw));
  assert.ok(!hidePassword(a).includes(pw));
});
