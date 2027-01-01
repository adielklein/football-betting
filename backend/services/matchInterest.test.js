const test = require('node:test');
const assert = require('node:assert');
const { generalScore, personalScore, habitsOf, rank, rangeOf, levelOf } = require('./matchInterest');
const { toActions, toolsFor, cleanPrefs, plainText, READ_TOOLS } = require('./goliAgent');

// מזהים ומדדי פופולריות אמיתיים מ-365
const T = {
  mta: { id: 566, name: 'מכבי תל אביב', popularity: 2673, countryId: 6, mainCompetitionId: 42 },
  hta: { id: 567, name: 'הפועל תל אביב', popularity: 825, countryId: 6, mainCompetitionId: 42 },
  hbs: { id: 579, name: 'הפועל באר שבע', popularity: 1399, countryId: 6, mainCompetitionId: 42 },
  azor: { id: 9001, name: 'הפועל אזור', popularity: 9, countryId: 6, mainCompetitionId: 50 },
  gat: { id: 9002, name: 'מכבי קרית גת', popularity: 24, countryId: 6, mainCompetitionId: 50 },
  real: { id: 131, name: 'ריאל מדריד', popularity: 88165, countryId: 2, mainCompetitionId: 11 },
  barca: { id: 132, name: 'ברצלונה', popularity: 82871, countryId: 2, mainCompetitionId: 11 },
  getafe: { id: 140, name: 'חטאפה', popularity: 4588, countryId: 2, mainCompetitionId: 11 },
  united: { id: 105, name: 'מנצ\'סטר יונייטד', popularity: 56688, countryId: 1, mainCompetitionId: 7 },
  forest: { id: 29, name: 'נוטינגהאם פורסט', popularity: 2274, countryId: 1, mainCompetitionId: 7 }
};
const game = (home, away, extra = {}) => ({ apiId: `365_${home.id}_${away.id}`, home, away, competitionId: 11, kickoffIso: '2026-12-27T18:00:00.000Z', ...extra });
const table = (rows) => new Map(rows.map(([t, position, played = 16]) => [t.id, { position, played, points: 40 - position, size: 20 }]));

test('קלאסיקו > דרבי תל אביב > קבוצה גדולה מול קטנה > קטנות', () => {
  const s = [game(T.real, T.barca), game(T.hta, T.mta, { competitionId: 49 }), game(T.real, T.getafe), game(T.azor, T.gat, { competitionId: 49 })].map((g) => generalScore(g).score);
  assert.deepEqual([...s].sort((a, b) => b - a), s);
  assert.equal(levelOf(s[0]), 'חובה');
  assert.equal(levelOf(s[3]), 'שגרתי');
  assert.ok(generalScore(game(T.barca, T.real)).why.includes('אל קלאסיקו')); // גם בסדר הפוך
});

test('טבלה: קרב צמרת, גם במשחק גביע לפי הליגה המשותפת; לא בתחילת עונה', () => {
  const cup = game(T.hta, T.mta, { competitionId: 49 });
  assert.ok(generalScore(cup, new Map([[42, table([[T.hta, 2], [T.mta, 1]])]])).why.includes('קרב צמרת: מקום 2 נגד מקום 1'));
  assert.ok(!generalScore(cup, new Map([[42, table([[T.hta, 2, 2], [T.mta, 1, 2]])]])).why.some((w) => /מקום/.test(w)));
});

test('שלב: חצי גמר לא מתבלבל עם גמר', () => {
  assert.ok(generalScore(game(T.real, T.getafe, { stage: 'חצי גמר' })).why.includes('חצי גמר'));
  assert.ok(generalScore(game(T.real, T.getafe, { stage: 'גמר' })).why.includes('גמר'));
  assert.ok(!generalScore(game(T.real, T.getafe, { stage: '32 האחרונות' })).why.includes('גמר'));
});

test('הרגלים: בכמה שבועות נבחרה הקבוצה, לא בכמה משחקים', () => {
  const m = (weekId, t1, t2, id1 = null) => ({ weekId, team1: t1.name, team2: t2.name, team1ExternalId: id1, team2ExternalId: String(t2.id) });
  const h = habitsOf([
    m('a', T.united, T.forest, '105'), m('b', T.united, T.getafe), m('c', T.united, T.barca, '105'),
    m('d', T.hbs, T.mta), m('d', T.hbs, T.hta), m('d', T.hbs, T.gat)
  ], () => 7);
  assert.equal(h.weeks, 4);
  assert.deepEqual([...h.teams], [['105', { name: T.united.name, count: 3, share: 0.75 }]]);
  assert.equal(h.comps.get(7).count, 4);
});

test('העדפות: מה שנאמר, ערכת הנושא וההרגלים; מה שלא מעניין יורד', () => {
  const g = game(T.united, T.forest, { competitionId: 7, competition: 'פרמיירליג' });
  assert.ok(personalScore(g, { like: ['מנצ\'סטר יונייטד'] }).score >= 40);
  assert.ok(personalScore(g, { teams: ['מנצ\'סטר יונייטד'] }).why[0].includes('ערכת הנושא'));
  assert.ok(personalScore(g, { like: ['פרמייר ליג'] }).score > 0);
  assert.ok(personalScore(g, { dislike: ['נוטינגהאם פורסט'] }).score < 0);
  const r = rank([g, game(T.real, T.getafe)], { tables: new Map(), prefs: { like: ['נוטינגהאם פורסט'] } });
  assert.deepEqual(r.mine.map((x) => x.f), [g]);
});

test('טווח: ברירת מחדל 7 ימים לפי שעון ישראל, לא בעבר ולא בלי גבול', () => {
  const now = Date.parse('2026-12-21T22:30:00Z'); // כבר 22.12 בישראל
  assert.deepEqual(rangeOf({}, now), { from: '2026-12-22', to: '2026-12-29' });
  assert.deepEqual(rangeOf({ from: '2026-12-01', days: 2 }, now), { from: '2026-12-22', to: '2026-12-24' });
  assert.deepEqual(rangeOf({ from: '2026-12-23', to: '2026-12-23' }, now), { from: '2026-12-23', to: '2026-12-23' });
  assert.deepEqual(rangeOf({ days: 500 }, now), { from: '2026-12-22', to: '2027-01-12' });
});

test('הכלי זמין גם למנהל ליגה; קריאת המסד עדיין לא', () => {
  const names = toolsFor('manager').map((t) => t.name);
  assert.ok(names.includes('upcoming_matches') && READ_TOOLS.has('upcoming_matches'));
  assert.ok(!names.includes('query_data'));
});

test('שמירת העדפות: מוסיף, מעביר בין הרשימות ושוכח - בכרטיס לאישור', async () => {
  const snap = { refs: { W: {}, M: {}, C: {}, F: {}, U: {} }, prefs: { like: ['מכבי חיפה', 'ארסנל'], dislike: ['ליברפול'] } };
  const r = await toActions([{ name: 'set_match_preferences', args: { like: ['ליברפול', 'אינטר'], forget: ['ארסנל'] } }], snap, { role: 'manager' });
  assert.deepEqual(r.actions[0].steps, [{ method: 'PUT', path: '/agent/preferences', body: { like: ['מכבי חיפה', 'ליברפול', 'אינטר'], dislike: [] } }]);
  assert.deepEqual(cleanPrefs({ like: ['א', 'א', 5, ''], dislike: 'x' }), { like: ['א'], dislike: [] });
});

test('הבועה בלי Markdown', () => {
  assert.equal(plainText('## כותרת\n* **דרבי** - 3-1\n- עוד'), 'כותרת\n• דרבי - 3-1\n• עוד');
});

test('תחרות בפגרה: החיפוש מתרחב וחוזר המשחק הבא; טווח מפורש לא מתרחב', async () => {
  const { upcomingMatches, nextOf } = require('./matchInterest');
  const asked = [];
  const find = async (a) => { asked.push(a.days); return a.days === 21 ? { range: 'רחב', total: 1, nextMatch: 'x' } : { range: 'שבוע', total: 0 }; };
  const r = await upcomingMatches({ competition: 'הליגה ההולנדית' }, {}, find);
  assert.equal(r.nextMatch, 'x');
  assert.match(r.searchedFurther, /שבוע/);
  await upcomingMatches({ competition: 'הליגה ההולנדית', from: '2027-01-01' }, {}, find);
  assert.deepEqual(asked, [undefined, 21, undefined]);
  const a = { ...game(T.real, T.barca), competition: 'לה ליגה' };
  assert.match(nextOf([a, { ...a, kickoffIso: '2026-12-20T18:00:00Z', home: T.getafe }]), /חטאפה/);
  assert.equal(nextOf([]), undefined);
});

test('רשימה ארוכה מקוצרת בלי להעלים תחרות, והסדר נשמר', () => {
  const { capFixtures } = require('./goliAgent');
  const list = [...Array.from({ length: 90 }, (_, i) => ({ leagueId: i % 2 ? 'a' : 'b', n: i })), { leagueId: 'dutch', n: 90 }];
  const out = capFixtures(list);
  assert.equal(out.length, 80);
  assert.ok(out.some((f) => f.leagueId === 'dutch'));
  assert.deepEqual(out.map((f) => f.n), [...out.map((f) => f.n)].sort((x, y) => x - y));
});
