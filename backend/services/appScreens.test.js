const test = require('node:test');
const assert = require('node:assert');
const { SCREENS, readScreen, fit } = require('./appScreens');
const { searchApp } = require('./appCode');

const U = { U1: { _id: 'a'.repeat(24), name: 'דני כהן' }, U2: { _id: 'b'.repeat(24), name: 'רון לוי' } };
const snap = { leagueId: 'c'.repeat(24), memberIds: Object.values(U).map((u) => u._id), refs: { U, W: {}, M: {} } };

test('כל מסך: נתיב GET בלי סיסמאות, שקיים בשרת', () => {
  const p = { league: 'L', user: 'U', week: 'W', match: 'M', month: 12, season: '2026-27' };
  for (const [k, s] of Object.entries(SCREENS)) {
    assert.ok(s.about, k);
    assert.ok(!/password/.test(s.path(p)), k);
    assert.ok(!/undefined/.test(s.path(p)), k);
  }
});

test('readScreen: שם שחקן הופך למזהה, עם ההרשאה והליגה של המנהל', async () => {
  let seen;
  const fetchImpl = async (url, o) => { seen = { url, ...o }; return { ok: true, json: async () => ({ points: 3, password: 'x' }) }; };
  const r = await readScreen({ screen: 'player_stats', user: 'דני כהן' }, snap, { auth: 'Bearer t', fetchImpl });
  assert.match(seen.url, new RegExp(`/api/stats/user/${U.U1._id}$`));
  assert.equal(seen.headers.Authorization, 'Bearer t');
  assert.equal(seen.headers['X-League'], snap.leagueId);
  assert.deepEqual(r.data, { points: 3 });
});

test('readScreen: מסך לא קיים, שחקן חסר ושגיאת שרת חוזרים כשגיאה ברורה', async () => {
  assert.match((await readScreen({ screen: 'constructor' }, snap)).error, /אין מסך/);
  assert.match((await readScreen({ screen: 'player_stats' }, snap)).error, /חסר user/);
  const fetchImpl = async () => ({ ok: false, status: 403, json: async () => ({ message: 'לא' }) });
  assert.match((await readScreen({ screen: 'today' }, snap, { fetchImpl })).error, /403.*לא/);
});

test('fit: רשימה ארוכה מקוצרת ומסומנת כחלקית', () => {
  const r = fit({ rows: Array.from({ length: 5000 }, (_, i) => ({ i, t: 'xxxxxxxxxxxxxxxxxxxx' })) });
  assert.ok(JSON.stringify(r.data).length <= 45000);
  assert.ok(r.truncated && /מתוך 5000/.test(r.warning));
  assert.equal(fit({ a: 1 }).truncated, undefined);
});

test('search_app: מוצא הסבר בקוד, ולא מוציא קבצים אחרים', () => {
  const r = searchApp({ q: 'McCannkey מהמר מתי' });
  assert.ok(r.rows.some((x) => x.file === 'services/mccannkey.js'));
  assert.match(searchApp({ file: '../.env' }).error, /אין קובץ/);
  assert.ok(searchApp({ file: 'services/scoring.js' }).code.includes('calculateMatchPoints'));
});
